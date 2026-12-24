using System.Text.Json;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // Visa payments with Stripe (the page side is wwwroot/js/stripe-pay.js).
    //   GET  /api/payments/config                 the public key for the page
    //   POST /api/payments/ad/{id}                pay for a hospital ad
    //   POST /api/payments/hall-booking/{id}      pay for an approved hall booking
    //   POST /api/payments/confirm                finish a payment after 3D Secure
    //
    // How a payment works:
    //   1. The page sends the card to Stripe (not to us) and gets a "pm_..." id.
    //   2. The page sends that id here.
    //   3. We check it is a Visa card, then ask Stripe to take the money (a "PaymentIntent", "pi_...").
    //   4. Stripe answers:
    //        "succeeded"        → we mark the ad / booking as paid.
    //        "requires_action"  → the bank wants 3D Secure. The page shows it, then calls /confirm.
    //
    // HALL BOOKINGS ARE SPLIT: 70% goes to the hall's Stripe account, 30% stays with BloodLink.
    //   The full price is charged first, then StripeApi.SendHallShare sends the 70% (Helpers/StripeApi.cs).
    //
    // We talk to Stripe with a normal HttpClient (Helpers/StripeApi.cs), so no extra package is needed.
    // Settings: appsettings.json → Stripe   (put the SecretKey in User Secrets, see README)
    public class PaymentsController : BaseController
    {
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;

        public PaymentsController(BloodLinkDbContext db, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.config = config;
            this.httpFactory = httpFactory;
        }

        // Our prices are in JOD. If Stripe charges in another currency (e.g. "usd"), we multiply by ExchangeRate.
        private string Currency => StripeApi.Currency(config);
        private decimal ExchangeRate => StripeApi.ExchangeRate(config);

        // The publishable key ("pk_...") is public: the page needs it to draw the card field.
        [HttpGet("/api/payments/config")]
        public IActionResult Config()
        {
            return Json(new
            {
                publishableKey = config["Stripe:PublishableKey"] ?? "",
                currency = Currency,
                exchangeRate = Currency == "jod" ? 1 : ExchangeRate,
                hallSharePercent = StripeApi.HallSharePercent(config)   // shown on the hall payment form
            });
        }

        // ---------------- Pay for an ad ----------------
        [Authorize(Roles = "Hospital")]
        [HttpPost("/api/payments/ad/{id}")]
        public async Task<IActionResult> PayAd(int id, [FromBody] PayForm form)
        {
            int orgId = CurrentUser()?.OrganizationId ?? 0;
            var ad = db.Advertisements.FirstOrDefault(a => a.Id == id && a.OrganizationId == orgId);
            if (ad == null) return Error("Ad not found.", 404);
            if (!ad.AwaitingPayment) return Error("This ad is already paid.");
            if (ad.EventDate < DateOnly.FromDateTime(DateTime.Now)) return Error("The event date can't be in the past.");
            AdRules.MoveToToday(ad);   // paid late? The days of the plan start today

            // The amount comes from the database, never from the page.
            var result = await Charge(form, ad.TotalPaid, "Ad #" + ad.Id);
            if (result.Error != null) return Error(result.Error);

            ad.PaymentIntentId = result.PaymentIntentId;
            if (result.Status == "succeeded") ad.AwaitingPayment = false;   // the ad is now visible
            db.SaveChanges();

            return Answer(result);
        }

        // ---------------- Pay for a hall booking ----------------
        [Authorize]
        [HttpPost("/api/payments/hall-booking/{id}")]
        public async Task<IActionResult> PayHallBooking(int id, [FromBody] PayForm form)
        {
            var booking = db.HallBookings.Include(b => b.Hall).FirstOrDefault(b => b.Id == id && b.RequestedById == CurrentUserId);
            if (booking == null) return Error("Booking not found.", 404);
            if (booking.Status != HallBookingStatus.Approved) return Error("This booking is not ready for payment.");

            // The full price is charged to BloodLink's account (transfer_group links it to the hall's transfer).
            var result = await Charge(form, booking.Price, "Hall booking #" + booking.Id, "BOOKING-" + booking.Id);
            if (result.Error != null) return Error(result.Error);

            booking.PaymentIntentId = result.PaymentIntentId;
            if (result.Status == "succeeded") await MarkPaid(booking);
            db.SaveChanges();

            return Answer(result);
        }

        // ---------------- After 3D Secure ----------------
        // The page calls this when the bank check is done. We ask Stripe if the money was taken.
        [Authorize]
        [HttpPost("/api/payments/confirm")]
        public async Task<IActionResult> Confirm([FromBody] ConfirmForm form)
        {
            if (form == null || string.IsNullOrEmpty(form.PaymentIntentId)) return Error("Missing payment.");

            // Find what this payment was for (we saved the pi_... id in step "Pay").
            int orgId = CurrentUser()?.OrganizationId ?? -1;
            var ad = db.Advertisements.FirstOrDefault(a => a.PaymentIntentId == form.PaymentIntentId && a.OrganizationId == orgId);
            var booking = db.HallBookings.Include(b => b.Hall).FirstOrDefault(b => b.PaymentIntentId == form.PaymentIntentId && b.RequestedById == CurrentUserId);
            if (ad == null && booking == null) return Error("Payment not found.", 404);

            var stripeAnswer = await Stripe(HttpMethod.Get, "payment_intents/" + Uri.EscapeDataString(form.PaymentIntentId), null);
            string status = stripeAnswer?.GetProperty("status").GetString() ?? "";
            if (status != "succeeded") return Error("The payment was not completed. Please try again.");

            if (ad != null) ad.AwaitingPayment = false;
            if (booking != null && booking.Status == HallBookingStatus.Approved) await MarkPaid(booking);
            db.SaveChanges();

            return Json(new { status = "succeeded" });
        }

        // ======================= Helpers =======================

        // The booking is paid: save it, split the price (70% hall / 30% BloodLink) and send the hall its 70%.
        // If the transfer fails (e.g. the hall is not connected to Stripe yet), the booking is still paid;
        // the conference supervisor can send the 70% later from the booking ("Send 70% to the hall").
        private async Task MarkPaid(HallBooking booking)
        {
            booking.Status = HallBookingStatus.Paid;
            booking.PaidAt = DateTime.UtcNow;
            booking.PaymentMethod = "Visa";
            StripeApi.SplitBooking(config, booking);

            string? error = await StripeApi.SendHallShare(httpFactory, config, booking);
            if (error != null) LogAdminAction($"Booking {booking.Id} is paid, but the hall's share was not sent: {error}", "x", "#d41d3d");
        }

        // What the page gets back (stripe-pay.js reads "status").
        private IActionResult Answer(ChargeResult result)
        {
            return Json(new
            {
                status = result.Status,
                clientSecret = result.ClientSecret,
                paymentIntentId = result.PaymentIntentId
            });
        }

        // Checks the card is Visa, then asks Stripe to take "amountJod".
        // transferGroup (optional) links the payment to the transfer of the hall's share.
        private async Task<ChargeResult> Charge(PayForm form, decimal amountJod, string description, string? transferGroup = null)
        {
            if (string.IsNullOrEmpty(config["Stripe:SecretKey"])) return new ChargeResult { Error = "Online payments are not set up yet." };
            if (form == null || string.IsNullOrEmpty(form.PaymentMethodId)) return new ChargeResult { Error = "Please enter your card." };

            // 1. Only Visa: ask Stripe which card brand this is.
            var card = await Stripe(HttpMethod.Get, "payment_methods/" + Uri.EscapeDataString(form.PaymentMethodId), null);
            if (card == null) return new ChargeResult { Error = "Your card could not be read. Please try again." };
            string brand = card.Value.GetProperty("card").GetProperty("brand").GetString() ?? "";
            if (brand != "visa") return new ChargeResult { Error = "Only Visa cards are accepted." };

            // 2. Take the money.
            var fields = new Dictionary<string, string>
            {
                ["amount"] = ToStripeAmount(amountJod).ToString(),
                ["currency"] = Currency,
                ["payment_method"] = form.PaymentMethodId,
                ["payment_method_types[]"] = "card",
                ["confirm"] = "true",
                ["description"] = "BloodLink - " + description
            };
            if (transferGroup != null) fields["transfer_group"] = transferGroup;
            var payment = await Stripe(HttpMethod.Post, "payment_intents", fields);
            if (payment == null) return new ChargeResult { Error = "The card was declined. Please try another Visa card." };

            string status = payment.Value.GetProperty("status").GetString() ?? "";
            if (status != "succeeded" && status != "requires_action")
                return new ChargeResult { Error = "The payment was not completed. Please try again." };

            return new ChargeResult
            {
                PaymentIntentId = payment.Value.GetProperty("id").GetString(),
                Status = status,
                ClientSecret = payment.Value.GetProperty("client_secret").GetString()
            };
        }

        // Stripe wants the amount in the smallest unit (cents / fils) — see StripeApi.ToStripeAmount.
        private long ToStripeAmount(decimal amountJod) => StripeApi.ToStripeAmount(config, amountJod);

        // Sends one request to Stripe. Returns the JSON answer, or null if Stripe said no.
        private async Task<JsonElement?> Stripe(HttpMethod method, string path, Dictionary<string, string>? fields)
        {
            return (await StripeApi.Send(httpFactory, config, method, path, fields)).Data;
        }

        private class ChargeResult
        {
            public string? Error { get; set; }
            public string? Status { get; set; }
            public string? PaymentIntentId { get; set; }
            public string? ClientSecret { get; set; }
        }

        public class PayForm
        {
            public string PaymentMethodId { get; set; } = "";
        }

        public class ConfirmForm
        {
            public string PaymentIntentId { get; set; } = "";
        }
    }
}

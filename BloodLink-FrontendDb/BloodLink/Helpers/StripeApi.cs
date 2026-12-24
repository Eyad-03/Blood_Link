using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using BloodLink.Models.Entities;

namespace BloodLink.Helpers
{
    // Small helper to talk to Stripe's web API (https://api.stripe.com/v1/...) with a normal HttpClient.
    // Used by PaymentsController (payments) and ConferenceVenuesController / ConferenceHallsController (connecting a hall to Stripe).
    //
    // HOW THE MONEY IS SPLIT (Stripe Connect — "separate charges and transfers"):
    //   1. When the conference supervisor approves a venue, the hall gets its own Stripe account
    //      (a "connected account", id "acct_..."). → CreateHallAccount below.
    //   2. A hospital pays a booking → the FULL price goes to BloodLink's Stripe account.
    //   3. Right after, we send 70% of it to the hall's Stripe account (a "transfer", id "tr_...").
    //      The other 30% stays with BloodLink. → PaymentsController.SendHallShare
    //
    // Settings (appsettings.json → Stripe):
    //   SecretKey        "sk_test_..." (keep it in User Secrets)
    //   HallSharePercent 70     → the part of every booking that goes to the hall
    //   ConnectCountry   "US"   → the country of the hall's test Stripe account
    //                            (Stripe Connect does not support Jordan, so the test account is made in the US)
    public static class StripeApi
    {
        // The answer of one Stripe request: Data when it worked, Error (Stripe's message) when it did not.
        public class Answer
        {
            public JsonElement? Data { get; set; }
            public string? Error { get; set; }
        }

        public static async Task<Answer> Send(IHttpClientFactory httpFactory, IConfiguration config,
            HttpMethod method, string path, Dictionary<string, string>? fields)
        {
            var request = new HttpRequestMessage(method, "https://api.stripe.com/v1/" + path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config["Stripe:SecretKey"]);
            if (fields != null) request.Content = new FormUrlEncodedContent(fields);

            try
            {
                var response = await httpFactory.CreateClient().SendAsync(request);
                var json = await response.Content.ReadFromJsonAsync<JsonElement>();
                if (response.IsSuccessStatusCode) return new Answer { Data = json };

                // Stripe explains the problem in { "error": { "message": "..." } }
                string message = json.TryGetProperty("error", out var error) && error.TryGetProperty("message", out var m)
                    ? m.GetString() ?? "" : "";
                return new Answer { Error = string.IsNullOrEmpty(message) ? "Stripe refused the request." : message };
            }
            catch (Exception ex)
            {
                return new Answer { Error = "Could not reach Stripe: " + ex.Message };
            }
        }

        // The hall's part of every booking (70 = 70%). The rest is BloodLink's fee.
        public static decimal HallSharePercent(IConfiguration config)
        {
            return decimal.Parse(config["Stripe:HallSharePercent"] ?? "70", CultureInfo.InvariantCulture);
        }

        // ---------------- Money ----------------
        // Our prices are in JOD. If Stripe charges in another currency (e.g. "usd"), we multiply by ExchangeRate.
        public static string Currency(IConfiguration config) => (config["Stripe:Currency"] ?? "usd").ToLower();

        public static decimal ExchangeRate(IConfiguration config) =>
            decimal.Parse(config["Stripe:ExchangeRate"] ?? "1", CultureInfo.InvariantCulture);

        // Stripe wants the amount in the smallest unit: cents for USD (x100),
        // fils for JOD (x1000, and it must end with 0).
        public static long ToStripeAmount(IConfiguration config, decimal amountJod)
        {
            if (Currency(config) == "jod") return (long)Math.Round(amountJod * 100) * 10;
            return (long)Math.Round(amountJod * ExchangeRate(config) * 100);
        }

        // Splits the price of a booking: 70% for the hall, 30% for BloodLink.
        public static void SplitBooking(IConfiguration config, HallBooking booking)
        {
            booking.HallShare = Math.Round(booking.Price * HallSharePercent(config) / 100, 2);
            booking.PlatformFee = booking.Price - booking.HallShare;
        }

        // Sends the hall its share of a PAID booking (a Stripe "transfer" to the hall's account).
        // booking.Hall must be loaded. Returns null when it worked, or the reason it did not.
        public static async Task<string?> SendHallShare(IHttpClientFactory httpFactory, IConfiguration config, HallBooking booking)
        {
            if (!string.IsNullOrEmpty(booking.StripeTransferId)) return null;   // already sent
            if (string.IsNullOrEmpty(booking.Hall.StripeAccountId)) return "The hall is not connected to Stripe yet.";
            if (string.IsNullOrEmpty(booking.PaymentIntentId)) return "This booking was not paid with Stripe.";
            if (booking.HallShare <= 0) SplitBooking(config, booking);

            // 1. Find the charge of the payment ("ch_..."). The transfer is linked to it ("source_transaction"),
            //    so Stripe sends the money as soon as the payment arrives.
            var payment = await Send(httpFactory, config, HttpMethod.Get, "payment_intents/" + Uri.EscapeDataString(booking.PaymentIntentId), null);
            if (payment.Data == null) return payment.Error;
            string chargeId = payment.Data.Value.TryGetProperty("latest_charge", out var c) ? c.GetString() ?? "" : "";
            if (chargeId == "") return "The payment has no charge yet.";

            // 2. Send 70% to the hall's Stripe account. The other 30% stays in BloodLink's account.
            var transfer = await Send(httpFactory, config, HttpMethod.Post, "transfers", new Dictionary<string, string>
            {
                ["amount"] = ToStripeAmount(config, booking.HallShare).ToString(),
                ["currency"] = Currency(config),
                ["destination"] = booking.Hall.StripeAccountId,
                ["source_transaction"] = chargeId,
                ["transfer_group"] = "BOOKING-" + booking.Id,
                ["description"] = $"BloodLink - {HallSharePercent(config)}% of hall booking #{booking.Id}",
                ["metadata[booking_id]"] = booking.Id.ToString()
            });
            if (transfer.Data == null) return transfer.Error;

            booking.StripeTransferId = transfer.Data.Value.GetProperty("id").GetString();
            return null;
        }

        // Creates a Stripe TEST connected account for a hall, so it can receive its 70%.
        // Returns the account id ("acct_...") or an error message.
        //
        // The bank details the owner entered (IBAN, bank name...) are saved on the hall for the record,
        // but Stripe cannot pay out to Jordanian banks, so the test account uses Stripe's test values:
        //   - bank account  "btok_us_verified"     (a test US bank account)
        //   - birth date 1901-01-01, SSN 0000, address "address_full_match" → Stripe marks it verified
        public static async Task<(string? AccountId, string? Error)> CreateHallAccount(
            IHttpClientFactory httpFactory, IConfiguration config, Hall hall, string contactName, string email, string? ip)
        {
            if (string.IsNullOrEmpty(config["Stripe:SecretKey"])) return (null, "Online payments are not set up yet (no Stripe SecretKey).");

            string country = config["Stripe:ConnectCountry"] ?? "US";
            var names = (contactName ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            string firstName = names.Length > 0 ? names[0] : "Hall";
            string lastName = names.Length > 1 ? string.Join(" ", names.Skip(1)) : "Owner";

            var fields = new Dictionary<string, string>
            {
                ["type"] = "custom",
                ["country"] = country,
                ["email"] = email,
                ["business_type"] = "individual",
                ["capabilities[transfers][requested]"] = "true",
                ["business_profile[name]"] = hall.Name,
                ["business_profile[mcc]"] = "7299",                               // "miscellaneous services"
                ["business_profile[url]"] = "https://accessible.stripe.com",      // Stripe's test website
                ["business_profile[product_description]"] = "Venue rental for blood donation events",
                ["individual[first_name]"] = firstName,
                ["individual[last_name]"] = lastName,
                ["individual[email]"] = email,
                ["individual[phone]"] = "+10000000000",
                ["individual[dob][day]"] = "1",
                ["individual[dob][month]"] = "1",
                ["individual[dob][year]"] = "1901",
                ["individual[address][line1]"] = "address_full_match",
                ["individual[address][city]"] = "New York",
                ["individual[address][state]"] = "NY",
                ["individual[address][postal_code]"] = "10001",
                ["individual[address][country]"] = country,
                ["individual[ssn_last_4]"] = "0000",
                ["individual[id_number]"] = "000000000",
                ["external_account"] = "btok_us_verified",
                ["tos_acceptance[date]"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),
                ["tos_acceptance[ip]"] = string.IsNullOrEmpty(ip) ? "127.0.0.1" : ip,
                // Saved on the Stripe account too, so the real bank is visible in the Stripe dashboard
                ["metadata[hall_id]"] = hall.Id.ToString(),
                ["metadata[bank_name]"] = hall.BankName ?? "",
                ["metadata[iban]"] = hall.Iban ?? "",
                ["metadata[account_holder]"] = hall.BankAccountHolder ?? ""
            };

            var answer = await Send(httpFactory, config, HttpMethod.Post, "accounts", fields);
            if (answer.Data == null) return (null, answer.Error);
            return (answer.Data.Value.GetProperty("id").GetString(), null);
        }
    }
}

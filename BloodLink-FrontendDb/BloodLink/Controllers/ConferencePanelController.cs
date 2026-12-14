using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.Forms;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The data of the conference supervisor dashboard (/Conference).
    // Only the "ConferenceSupervisor" role can use it.
    // (ConferenceController only returns the page; this controller sends the data.)
    //
    //   GET /api/conference/bookings        all hall booking requests
    //   GET /api/conference/halls           the halls (venues)
    //   PUT /api/conference/bookings/{id}   approve | reject-booking | complete
    //   POST /api/conference/bookings/{id}/transfer   send the hall its 70% (if it was not sent on payment)
    //   GET /api/conference/venue-requests       requests to add a new hall
    //   PUT /api/conference/venue-requests/{id}  approve (creates the hall + its Stripe account) | reject
    //   POST /api/conference/halls/{id}/stripe   connect a hall to Stripe again (if it failed on approval)
    //
    // The admin can still SEE the bookings (GET /api/admin/bookings), but cannot change them.
    [Authorize(Roles = "ConferenceSupervisor")]
    public class ConferencePanelController : BaseController
    {
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;

        public ConferencePanelController(BloodLinkDbContext db, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.config = config;
            this.httpFactory = httpFactory;
        }

        [HttpGet("/api/conference/bookings")]
        public IActionResult Bookings()
        {
            var list = db.HallBookings.Include(b => b.Hall).Include(b => b.Documents)
                .OrderByDescending(b => b.CreatedAt).ToList();
            return Json(list.Select(HallsController.ToJson));
        }

        [HttpGet("/api/conference/halls")]
        public IActionResult Halls()
        {
            var halls = db.Halls.OrderBy(h => h.Id).ToList();
            return Json(halls.Select(h => new
            {
                id = h.Id,
                name = h.Name,
                governorate = h.Governorate,
                capacity = h.Capacity,
                price = h.Price,
                isActive = h.IsActive,
                bankName = h.BankName ?? "",
                iban = h.Iban ?? "",
                stripeConnected = !string.IsNullOrEmpty(h.StripeAccountId)   // can it receive its 70%?
            }));
        }

        // Connects a hall to Stripe (creates its connected account), so it receives 70% of each booking.
        // Used when it failed while approving the venue, and for the old halls that were added before this.
        [HttpPost("/api/conference/halls/{id}/stripe")]
        public async Task<IActionResult> ConnectStripe(int id)
        {
            var hall = db.Halls.Find(id);
            if (hall == null) return Error("Hall not found.", 404);
            if (!string.IsNullOrEmpty(hall.StripeAccountId)) return Json(new { ok = true, accountId = hall.StripeAccountId });

            // The contact person of the venue request (old halls have none)
            var request = db.VenueRequests.FirstOrDefault(v => v.HallId == hall.Id);
            var (accountId, error) = await StripeApi.CreateHallAccount(httpFactory, config, hall,
                request?.ContactName ?? hall.Name, request?.Email ?? $"hall{hall.Id}@bloodlink.test",
                HttpContext.Connection.RemoteIpAddress?.ToString());
            if (accountId == null) return Error("Stripe: " + error);

            hall.StripeAccountId = accountId;
            LogAdminAction($"Conference supervisor connected \"{hall.Name}\" to Stripe", "check", "#13895f");
            db.SaveChanges();
            return Json(new { ok = true, accountId });
        }

        // action: approve | reject-booking | complete
        [HttpPut("/api/conference/bookings/{id}")]
        public IActionResult Decide(int id, [FromBody] AdminDecisionForm form)
        {
            var booking = db.HallBookings.Find(id);
            if (booking == null) return Error("Booking not found.", 404);
            if (form == null) return Error("Unknown action.");

            if (form.Action == "approve")
            {
                if (booking.Status != HallBookingStatus.PendingApproval) return Error("Only new requests can be approved.");
                booking.Status = HallBookingStatus.Approved;
                booking.AdminNote = string.IsNullOrWhiteSpace(form.Note) ? "Your request has been approved. You can now pay to confirm." : form.Note;
                LogAdminAction($"Conference supervisor approved booking {id}", "check", "#13895f");
            }
            else if (form.Action == "reject-booking")
            {
                if (booking.Status != HallBookingStatus.PendingApproval && booking.Status != HallBookingStatus.Approved)
                    return Error("This request can no longer be rejected.");
                if (string.IsNullOrWhiteSpace(form.Note)) return Error("Add a short reason for the requester.");
                booking.Status = HallBookingStatus.Rejected;
                booking.AdminNote = form.Note;
                LogAdminAction($"Conference supervisor rejected booking {id}", "x", "#d41d3d");
            }
            else if (form.Action == "complete")
            {
                if (booking.Status != HallBookingStatus.Approved && booking.Status != HallBookingStatus.Paid)
                    return Error("Only approved or paid bookings can be completed.");
                booking.Status = HallBookingStatus.Completed;
                booking.AdminNote = string.IsNullOrWhiteSpace(form.Note) ? "Your booking has been processed and completed." : form.Note;
                LogAdminAction($"Conference supervisor completed booking {id}", "star", "#6a4bc4");
            }
            else return Error("Unknown action.");

            // The decision is saved in the admin "Recent activity" log too, so the admin can follow it.
            db.SaveChanges();
            return Json(new { ok = true });
        }

        // Sends the hall its 70% of a paid booking again (e.g. the hall was not connected to Stripe at payment time).
        [HttpPost("/api/conference/bookings/{id}/transfer")]
        public async Task<IActionResult> SendHallShare(int id)
        {
            var booking = db.HallBookings.Include(b => b.Hall).FirstOrDefault(b => b.Id == id);
            if (booking == null) return Error("Booking not found.", 404);
            if (booking.Status != HallBookingStatus.Paid && booking.Status != HallBookingStatus.Completed)
                return Error("Only paid bookings can be sent to the hall.");

            string? error = await StripeApi.SendHallShare(httpFactory, config, booking);
            if (error != null) return Error("Stripe: " + error);

            LogAdminAction($"Conference supervisor sent {booking.HallShare} JOD to \"{booking.Hall.Name}\" (booking {id})", "check", "#13895f");
            db.SaveChanges();
            return Json(new { ok = true });
        }

        // ================= Requests to ADD a new hall ("List your venue") =================

        [HttpGet("/api/conference/venue-requests")]
        public IActionResult VenueRequests()
        {
            var list = db.VenueRequests.Include(v => v.Documents)
                .OrderByDescending(v => v.CreatedAt).ToList();
            return Json(list.Select(VenueRequestsController.ToJson));
        }

        // action: approve | reject
        //   approve → a new Hall is created from the request and appears on the Hall page
        //   reject  → the owner sees the reason (note) in "My Requests"
        [HttpPut("/api/conference/venue-requests/{id}")]
        public async Task<IActionResult> DecideVenue(int id, [FromBody] AdminDecisionForm form)
        {
            var request = db.VenueRequests.Find(id);
            if (request == null) return Error("Request not found.", 404);
            if (form == null) return Error("Unknown action.");
            if (request.Status != VenueRequestStatus.Pending) return Error("This request was already reviewed.");
            string? stripeError = null;   // filled if the hall could not be connected to Stripe

            if (form.Action == "approve")
            {
                var hall = new Hall
                {
                    Name = request.Name,
                    Governorate = request.Governorate,
                    EntityType = request.EntityType,
                    Location = request.Location,
                    Capacity = request.Capacity,
                    Price = request.Price,
                    Rating = 0,              // no reviews yet (the page shows "New")
                    Tag = "New venue",
                    ImageUrl = $"/api/venues/photo/{request.Id}",
                    Description = request.Description,
                    SupportedEvents = request.SupportedEvents,
                    Features = request.Features,
                    IsActive = true,
                    // where the hall receives its 70%
                    BankAccountHolder = request.BankAccountHolder,
                    BankName = request.BankName,
                    Iban = request.Iban,
                    SwiftCode = request.SwiftCode
                };
                db.Halls.Add(hall);
                db.SaveChanges();   // now the hall has an Id

                // Give the hall its own Stripe account, so 70% of every booking is sent to it.
                // If Stripe says no, the hall is still listed; the supervisor can retry from "Halls".
                var (accountId, error) = await StripeApi.CreateHallAccount(httpFactory, config, hall,
                    request.ContactName, request.Email, HttpContext.Connection.RemoteIpAddress?.ToString());
                hall.StripeAccountId = accountId;
                stripeError = error;

                request.HallId = hall.Id;
                request.Status = VenueRequestStatus.Approved;
                request.SupervisorNote = string.IsNullOrWhiteSpace(form.Note) ? "Your venue is now listed on BloodLink and can be booked." : form.Note;
                LogAdminAction($"Conference supervisor added the venue \"{request.Name}\"", "check", "#13895f");
            }
            else if (form.Action == "reject")
            {
                if (string.IsNullOrWhiteSpace(form.Note)) return Error("Add a short reason for the venue owner.");
                request.Status = VenueRequestStatus.Rejected;
                request.SupervisorNote = form.Note;
                LogAdminAction($"Conference supervisor rejected the venue \"{request.Name}\"", "x", "#d41d3d");
            }
            else return Error("Unknown action.");

            request.ReviewedAt = DateTime.UtcNow;
            db.SaveChanges();
            return Json(new { ok = true, hallId = request.HallId, stripeError });
        }
    }
}

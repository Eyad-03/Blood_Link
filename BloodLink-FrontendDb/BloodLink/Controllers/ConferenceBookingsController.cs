using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Booking requests": hospitals ask to book a hall (HallBookingsController), and the supervisor decides:
    //   approve  → the hospital can pay
    //   reject   → the hospital sees the reason
    //   complete → the booking is done (after the event)
    public class ConferenceBookingsController : ConferenceBaseController
    {
        private readonly IWebHostEnvironment env;
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;

        public ConferenceBookingsController(BloodLinkDbContext db, IWebHostEnvironment env, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.env = env;
            this.config = config;
            this.httpFactory = httpFactory;
        }

        // GET: /ConferenceBookings?status=Paid&search=zaha&open=4&doc=10
        // open = the booking in the window,   doc = the document that is open over the window
        public IActionResult Index(HallBookingStatus? status, string? search, int? open, int? doc)
        {
            // The bookings that wait for the supervisor come first.
            return View(BookingList.Load(db, env, status, search, open, doc, HallBookingStatus.PendingApproval, HallBookingStatus.Paid));
        }

        // The window has one form with several buttons. Every button sends the form to one of these actions.
        // "note" is the message to the hospital.

        // POST: /ConferenceBookings/Approve/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Approve(int id, string? note)
        {
            var booking = db.HallBookings.Find(id);
            if (booking == null) return NotFound();
            if (booking.Status != HallBookingStatus.PendingApproval) return Back(id, "Only new requests can be approved.");

            booking.Status = HallBookingStatus.Approved;
            booking.AdminNote = string.IsNullOrWhiteSpace(note) ? "Your request has been approved. You can now pay to confirm." : note.Trim();
            LogAdminAction($"Conference supervisor approved booking {id}", "check", "#13895f");
            db.SaveChanges();
            return Back(id, $"{id} approved — payment is now unlocked for the requester.", good: true);
        }

        // POST: /ConferenceBookings/Reject/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Reject(int id, string? note)
        {
            var booking = db.HallBookings.Find(id);
            if (booking == null) return NotFound();
            if (booking.Status != HallBookingStatus.PendingApproval && booking.Status != HallBookingStatus.Approved)
                return Back(id, "This request can no longer be rejected.");
            if (string.IsNullOrWhiteSpace(note)) return Back(id, "Add a short reason for the requester.");

            booking.Status = HallBookingStatus.Rejected;
            booking.AdminNote = note.Trim();
            LogAdminAction($"Conference supervisor rejected booking {id}", "x", "#d41d3d");
            db.SaveChanges();
            return Back(id, $"{id} rejected.");
        }

        // POST: /ConferenceBookings/Complete/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Complete(int id, string? note)
        {
            var booking = db.HallBookings.Find(id);
            if (booking == null) return NotFound();
            if (booking.Status != HallBookingStatus.Approved && booking.Status != HallBookingStatus.Paid)
                return Back(id, "Only approved or paid bookings can be completed.");

            booking.Status = HallBookingStatus.Completed;
            booking.AdminNote = string.IsNullOrWhiteSpace(note) ? "Your booking has been processed and completed." : note.Trim();
            LogAdminAction($"Conference supervisor completed booking {id}", "star", "#6a4bc4");
            db.SaveChanges();
            return Back(id, $"{id} marked completed — the user will see it in My Requests.", good: true);
        }

        // POST: /ConferenceBookings/SendHallShare/5
        // Sends the hall its 70% of a paid booking (when it was not sent at the time of the payment).
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> SendHallShare(int id)
        {
            var booking = db.HallBookings.Include(b => b.Hall).FirstOrDefault(b => b.Id == id);
            if (booking == null) return NotFound();
            if (booking.Status != HallBookingStatus.Paid && booking.Status != HallBookingStatus.Completed)
                return Back(id, "Only paid bookings can be sent to the hall.");

            string? error = await StripeApi.SendHallShare(httpFactory, config, booking);
            if (error != null) return Back(id, "Stripe: " + error);

            LogAdminAction($"Conference supervisor sent {booking.HallShare} JOD to \"{booking.Hall.Name}\" (booking {id})", "check", "#13895f");
            db.SaveChanges();
            return Back(id, $"{booking.HallShare} JOD sent to {booking.Hall.Name}.", good: true);
        }

        // Back to the window with a message.
        private IActionResult Back(int id, string message, bool good = false)
        {
            if (good) ShowSuccess(message);
            else ShowMessage(message);
            return GoBack("/ConferenceBookings?open=" + id);
        }
    }
}

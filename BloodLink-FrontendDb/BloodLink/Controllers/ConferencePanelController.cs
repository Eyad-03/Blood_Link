using BloodLink.Data;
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
    //
    // The admin can still SEE the bookings (GET /api/admin/bookings), but cannot change them.
    [Authorize(Roles = "ConferenceSupervisor")]
    public class ConferencePanelController : BaseController
    {
        public ConferencePanelController(BloodLinkDbContext db) : base(db) { }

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
                isActive = h.IsActive
            }));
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
    }
}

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
    //   GET /api/conference/venue-requests       requests to add a new hall
    //   PUT /api/conference/venue-requests/{id}  approve (creates the hall) | reject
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
        public IActionResult DecideVenue(int id, [FromBody] AdminDecisionForm form)
        {
            var request = db.VenueRequests.Find(id);
            if (request == null) return Error("Request not found.", 404);
            if (form == null) return Error("Unknown action.");
            if (request.Status != VenueRequestStatus.Pending) return Error("This request was already reviewed.");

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
                    IsActive = true
                };
                db.Halls.Add(hall);
                db.SaveChanges();   // now the hall has an Id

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
            return Json(new { ok = true, hallId = request.HallId });
        }
    }
}

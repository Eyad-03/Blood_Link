using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The conference supervisor dashboard: the first page and the event schedule.
    // The other pages have their own controllers:
    //   ConferenceBookingsController, ConferenceVenuesController, ConferenceHallsController
    public class ConferenceController : ConferenceBaseController
    {
        public ConferenceController(BloodLinkDbContext db) : base(db) { }

        // GET: /Conference
        public IActionResult Index()
        {
            var bookings = db.HallBookings.Include(b => b.Hall).OrderBy(b => b.CreatedAt).ToList();
            var approved = bookings.Where(b => b.Status != HallBookingStatus.PendingApproval && b.Status != HallBookingStatus.Rejected);

            var model = new ConferenceHomeViewModel
            {
                Bookings = bookings,
                Waiting = bookings.Where(b => b.Status == HallBookingStatus.PendingApproval || b.Status == HallBookingStatus.Paid).ToList(),
                Upcoming = BookingList.Upcoming(db),
                NewVenues = db.VenueRequests.Count(v => v.Status == VenueRequestStatus.Pending)
            };
            model.Chart.AddLine("New requests", "#f0a531", bookings.Select(b => b.CreatedAt));
            model.Chart.AddLine("Approved", "#13895f", approved.Select(b => b.CreatedAt));
            return View(model);
        }

        // GET: /Conference/Schedule
        public IActionResult Schedule(int page = 1)
        {
            return View(OnePage(BookingList.Upcoming(db), page));
        }
    }
}

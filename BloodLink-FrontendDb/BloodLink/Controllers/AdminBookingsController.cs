using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // "Hall bookings" of the admin: view only.
    // The conference supervisor approves or rejects them (ConferenceBookingsController).
    public class AdminBookingsController : AdminBaseController
    {
        private readonly IWebHostEnvironment env;

        public AdminBookingsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // GET: /AdminBookings?status=Paid&search=zaha&open=4&doc=10
        public IActionResult Index(HallBookingStatus? status, string? search, int? open, int? doc, int page = 1)
        {
            // The bookings in progress come first.
            var model = BookingList.Load(db, env, status, search, open, doc,
                HallBookingStatus.PendingApproval, HallBookingStatus.Approved, HallBookingStatus.Paid);
            model.Rows = OnePage(model.Rows, page);
            return View(model);
        }
    }
}

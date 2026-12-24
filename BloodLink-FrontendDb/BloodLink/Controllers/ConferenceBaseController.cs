using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace BloodLink.Controllers
{
    // All the pages of the conference supervisor inherit from this class.
    [Authorize(Roles = "ConferenceSupervisor")]
    public abstract class ConferenceBaseController : BaseController
    {
        protected ConferenceBaseController(BloodLinkDbContext db) : base(db) { }

        // This runs after every action. When the action shows a page, we add the numbers of the sidebar.
        public override void OnActionExecuted(ActionExecutedContext context)
        {
            if (context.Result is not ViewResult) return;

            ViewBag.Sidebar = new ConferenceSidebar
            {
                Bookings = db.HallBookings.Count(b => b.Status == HallBookingStatus.PendingApproval || b.Status == HallBookingStatus.Paid),
                Upcoming = BookingList.Upcoming(db).Count,
                Venues = db.VenueRequests.Count(v => v.Status == VenueRequestStatus.Pending)
            };
        }
    }
}

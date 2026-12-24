using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The bell of the conference dashboard. notifications.js asks for the list every minute
    // without reloading the page, so this action returns JSON.
    public class ConferenceNotificationsController : ConferenceBaseController
    {
        public ConferenceNotificationsController(BloodLinkDbContext db) : base(db) { }

        // GET: /ConferenceNotifications
        public IActionResult Index()
        {
            var items = new List<NotificationItem>();

            // 1. New halls
            foreach (var v in db.VenueRequests.Where(v => v.Status == VenueRequestStatus.Pending).OrderByDescending(v => v.CreatedAt))
                items.Add(new NotificationItem
                {
                    Id = $"venue-{v.Id}", Icon = "🏛", Tone = "amber",
                    Title = $"New venue: {v.Name}",
                    Text = $"{v.OwnerName} · {v.Governorate} · {v.Capacity} people",
                    Time = Format.Iso(v.CreatedAt),
                    Href = $"/ConferenceVenues?open={v.Id}"
                });

            // 2. New bookings and paid bookings
            var bookings = db.HallBookings.Include(b => b.Hall)
                .Where(b => b.Status == HallBookingStatus.PendingApproval || b.Status == HallBookingStatus.Paid)
                .OrderByDescending(b => b.CreatedAt);
            foreach (var b in bookings)
            {
                bool paid = b.Status == HallBookingStatus.Paid;
                items.Add(new NotificationItem
                {
                    Id = $"conf-{b.Id}-{b.Status}", Icon = paid ? "💳" : "📥", Tone = paid ? "blue" : "amber",
                    Title = paid ? $"{b.OrganizationName} paid" : $"New request from {b.OrganizationName}",
                    Text = paid ? $"{b.Hall.Name} · ready to mark completed" : $"{b.Hall.Name} · {Format.Day(b.EventDate)}",
                    Time = Format.Iso(b.CreatedAt),
                    Href = $"/ConferenceBookings?open={b.Id}"
                });
            }
            return Json(items);
        }
    }
}

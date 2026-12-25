using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The bell in the navbar (donor and patient; the hospital has HospitalNotificationsController). It asks for new notifications every minute
    // without reloading the page, so this action returns JSON to notifications.js.
    [Authorize(Roles = "Donor,Recipient")]
    public class NotificationsController : BaseController
    {
        public NotificationsController(BloodLinkDbContext db) : base(db) { }

        // GET: /api/notifications
        [HttpGet("/api/notifications")]
        public IActionResult List()
        {
            bool donor = User.IsInRole("Donor");
            var items = donor ? DonorItems() : RecipientItems();
            items = items.OrderByDescending(i => i.Time).ToList();

            // New chat messages come first.
            string page = donor ? "/Donor/Requests" : "/Recipient/Requests";
            var chats = ChatRules.UnreadCounts(db, CurrentUserId).Select(chat => new NotificationItem
            {
                Id = $"chat-{chat.Key}-{chat.Value}",
                Icon = "💬",
                Tone = "blue",
                Title = chat.Value == 1 ? "1 new message" : chat.Value + " new messages",
                Text = $"In the chat of request #{chat.Key}",
                Href = page
            });
            return Json(chats.Concat(items));
        }

        private List<NotificationItem> DonorItems()
        {
            var items = new List<NotificationItem>();

            // Requests that wait for my answer.
            var requests = db.BloodRequests
                .Include(r => r.Recipient)
                .Include(r => r.Hospital)
                .Where(r => r.DonorId == CurrentUserId && r.Status == BloodRequestStatus.Pending)
                .ToList();
            foreach (var r in requests)
            {
                string place = r.Hospital == null ? "" : " at " + r.Hospital.Name;
                items.Add(new NotificationItem
                {
                    Id = $"req-{r.Id}",
                    Icon = "🩸",
                    Tone = "red",
                    Title = r.Priority == RequestPriority.Urgent ? "Urgent blood request" : "New blood request",
                    Text = $"{r.Recipient.FullName} needs {Format.Blood(r.BloodType)}{place}",
                    Time = Format.Iso(r.CreatedAt),
                    Href = $"/Donor/Requests?open={r.Id}"
                });
            }

            // The hospital answered my appointment.
            var visits = db.DonationAppointments
                .Include(a => a.Organization)
                .Where(a => a.DonorId == CurrentUserId && (a.Status == AppointmentStatus.Approved || a.Status == AppointmentStatus.Declined))
                .OrderByDescending(a => a.CreatedAt)
                .Take(10)
                .ToList();
            foreach (var a in visits)
            {
                bool yes = a.Status == AppointmentStatus.Approved;
                string text = a.Organization.Name;
                if (yes) text += $" · {Format.Date(a.ConfirmedDate ?? a.RequestedDate)} {Format.Time(a.ConfirmedTime ?? a.RequestedTime)}";
                else if (!string.IsNullOrEmpty(a.DeclineReason)) text += " · " + a.DeclineReason;

                items.Add(new NotificationItem
                {
                    Id = $"appt-{a.Id}-{a.Status}",
                    Icon = yes ? "✓" : "✕",
                    Tone = yes ? "green" : "amber",
                    Title = yes ? "Appointment approved" : "Appointment declined",
                    Text = text,
                    Time = Format.Iso(a.UpdatedAt),
                    Href = $"/Donor/MyAppointments?id={a.Id}"
                });
            }
            return items;
        }

        private List<NotificationItem> RecipientItems()
        {
            var items = new List<NotificationItem>();

            // A donor answered my request.
            var requests = db.BloodRequests
                .Include(r => r.Donor)
                .Where(r => r.RecipientId == CurrentUserId && r.Status != BloodRequestStatus.Pending && r.RespondedAt != null)
                .OrderByDescending(r => r.CreatedAt)
                .Take(10)
                .ToList();
            foreach (var r in requests)
            {
                string donor = r.Donor.FullName, type = Format.Blood(r.BloodType);
                string title = $"{donor} accepted your request", text = $"{type} · you can now contact the donor";
                if (r.Status != BloodRequestStatus.Accepted) text = $"{type} · request #{r.Id}";
                if (r.Status == BloodRequestStatus.Declined) title = $"{donor} declined your request";
                if (r.Status == BloodRequestStatus.Completed) title = $"Donation completed by {donor}";
                if (r.Status == BloodRequestStatus.Cancelled) title = $"The donation from {donor} didn't take place";
                bool bad = r.Status == BloodRequestStatus.Declined || r.Status == BloodRequestStatus.Cancelled;

                items.Add(new NotificationItem
                {
                    Id = $"sent-{r.Id}-{r.Status}",
                    Icon = bad ? "✕" : "✓",
                    Tone = bad ? "amber" : "green",
                    Title = title,
                    Text = text,
                    Time = Format.Iso(r.CreatedAt),
                    Href = $"/Recipient/Requests?id={r.Id}"
                });
            }
            return items;
        }
    }
}

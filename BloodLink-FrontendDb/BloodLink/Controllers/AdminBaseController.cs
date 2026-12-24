using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // All the pages of the admin console inherit from this class.
    [Authorize(Roles = "Admin")]
    public abstract class AdminBaseController : BaseController
    {
        protected AdminBaseController(BloodLinkDbContext db) : base(db) { }

        // This runs after every action. When the action shows a page, we add the numbers of the sidebar.
        public override void OnActionExecuted(ActionExecutedContext context)
        {
            if (context.Result is not ViewResult) return;

            var accounts = db.Organizations.Include(o => o.Documents).Where(o => o.Status == OrganizationStatus.Pending).ToList();
            var reports = db.Reports.Where(r => r.Status != ReportStatus.Resolved).ToList();

            // Everything that waits for the admin, the oldest first.
            // (Hall bookings are not here: the conference supervisor handles them.)
            var waiting = new List<WaitingItem>();
            foreach (var o in accounts)
                waiting.Add(new WaitingItem
                {
                    Kind = "account",
                    Title = o.Name,
                    Text = $"{Format.OrgType(o.Type)} · {o.City} · {o.Documents.Count(d => d.FileSizeBytes != null)}/3 documents",
                    Time = o.RegisteredAt,
                    Href = "/AdminAccounts?open=" + o.Id
                });
            foreach (var r in reports)
                waiting.Add(new WaitingItem
                {
                    Kind = "report",
                    Title = r.Title,
                    Text = $"{r.Category} · from {r.FromName}",
                    Time = r.CreatedAt,
                    Href = "/AdminReports?open=" + r.Id
                });

            ViewBag.Sidebar = new AdminSidebar
            {
                Users = db.Users.Count(u => u.Role == UserRole.Donor || u.Role == UserRole.Recipient) + db.Organizations.Count(),
                Accounts = accounts.Count,
                Bookings = db.HallBookings.Count(b => b.Status != HallBookingStatus.Completed && b.Status != HallBookingStatus.Rejected),
                Reports = reports.Count,
                Waiting = waiting.OrderBy(w => w.Time).ToList()
            };
        }
    }
}

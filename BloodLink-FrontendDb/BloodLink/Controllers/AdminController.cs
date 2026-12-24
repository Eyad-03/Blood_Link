using BloodLink.Data;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // The first page of the admin console (Overview). The other pages have their own controllers:
    //   AdminUsersController, AdminAccountsController, AdminBookingsController, AdminReportsController
    public class AdminController : AdminBaseController
    {
        public AdminController(BloodLinkDbContext db) : base(db) { }

        // GET: /Admin
        public IActionResult Index()
        {
            var model = new AdminHomeViewModel
            {
                Accounts = db.Organizations.ToList(),
                Bookings = db.HallBookings.ToList(),
                Reports = db.Reports.ToList(),
                Activity = db.AdminActivityLogs.OrderByDescending(l => l.CreatedAt).Take(8).ToList()
            };
            model.Chart.AddLine("Sign-ups", "#d41d3d", model.Accounts.Select(o => o.RegisteredAt));
            model.Chart.AddLine("Booking requests", "#f0a531", model.Bookings.Select(b => b.CreatedAt));
            model.Chart.AddLine("Reports", "#3a72c9", model.Reports.Select(r => r.CreatedAt));
            return View(model);
        }
    }
}

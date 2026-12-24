using BloodLink.Data;
using BloodLink.Helpers;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Halls": every hall with its bookings and its income.
    public class ConferenceHallsController : ConferenceBaseController
    {
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;

        public ConferenceHallsController(BloodLinkDbContext db, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.config = config;
            this.httpFactory = httpFactory;
        }

        // GET: /ConferenceHalls
        public IActionResult Index()
        {
            ViewBag.HallSharePercent = StripeApi.HallSharePercent(config);
            return View(db.Halls.Include(h => h.Bookings).OrderBy(h => h.Id).ToList());
        }

        // POST: /ConferenceHalls/ConnectStripe/3
        // Creates the Stripe account of the hall, so it receives its part of every booking.
        // Used when it failed while approving the hall, and for the old halls.
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ConnectStripe(int id)
        {
            var hall = db.Halls.Find(id);
            if (hall == null) return NotFound();
            if (!string.IsNullOrEmpty(hall.StripeAccountId)) return RedirectToAction("Index");

            // The contact person of the request (old halls have none)
            var request = db.VenueRequests.FirstOrDefault(v => v.HallId == hall.Id);
            var (accountId, error) = await StripeApi.CreateHallAccount(httpFactory, config, hall,
                request?.ContactName ?? hall.Name, request?.Email ?? $"hall{hall.Id}@bloodlink.test",
                HttpContext.Connection.RemoteIpAddress?.ToString());

            if (accountId == null)
            {
                ShowMessage("Stripe: " + error);
                return RedirectToAction("Index");
            }

            hall.StripeAccountId = accountId;
            LogAdminAction($"Conference supervisor connected \"{hall.Name}\" to Stripe", "check", "#13895f");
            db.SaveChanges();
            ShowSuccess("The hall is connected to Stripe — it now receives its share of every booking.");
            return RedirectToAction("Index");
        }
    }
}

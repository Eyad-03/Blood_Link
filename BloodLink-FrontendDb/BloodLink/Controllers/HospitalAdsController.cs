using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Advertisements": the hospital writes an ad and pays for it.
    //   1. Create saves the ad with AwaitingPayment = true, so nobody sees it.
    //   2. The page opens the payment window (stripe-pay.js + PaymentsController.PayAd).
    //   3. After the payment AwaitingPayment = false, and the ad appears on /Home/Ads.
    // The plans and the prices are in Helpers/AdRules.cs.
    public class HospitalAdsController : HospitalBaseController
    {
        public HospitalAdsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalAds?status=Active&pay=5   (pay = the ad in the payment window)
        public IActionResult Index(string? status, int? pay, int page = 1)
        {
            var form = new NewAdViewModel { Phone = db.Organizations.Find(MyOrgId)!.Phone ?? "" };
            var model = BuildPage(status, form, page);

            model.PayAd = model.All.FirstOrDefault(a => a.Id == pay && AdRules.Status(a) == "Unpaid");
            if (model.PayAd != null) AdRules.MoveToToday(model.PayAd);   // only for showing (see AsNoTracking below)
            return View(model);
        }

        // GET: /HospitalAds/Create   (the page was refreshed after an error) → the normal page
        [HttpGet]
        public IActionResult Create()
        {
            return RedirectToAction("Index");
        }

        // POST: /HospitalAds/Create
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Create(NewAdViewModel newAd)
        {
            if (newAd.StartDate < Today)
                ModelState.AddModelError("NewAd.StartDate", "The ad can't go live on a past date.");
            if (newAd.EventDate < Today)
                ModelState.AddModelError("NewAd.EventDate", "The event date can't be in the past.");
            else if (newAd.EventDate < newAd.StartDate)
                ModelState.AddModelError("NewAd.StartDate", "The ad must go live on or before the event date.");
            if (newAd.EndTime <= newAd.StartTime)
                ModelState.AddModelError("NewAd.EndTime", "The end time must be after the start time.");
            if (!ModelState.IsValid) return View("Index", BuildPage(null, newAd));

            var plan = AdRules.PlanOf(newAd.Plan);
            var ad = new Advertisement
            {
                OrganizationId = MyOrgId,
                Title = newAd.Title.Trim(),
                Department = newAd.Department,
                Category = newAd.Category,
                Badge = newAd.Badge?.Trim(),
                Description = newAd.Description.Trim(),
                EventDate = newAd.EventDate!.Value,
                StartTime = newAd.StartTime,
                EndTime = newAd.EndTime,
                Location = newAd.Location.Trim(),
                Phone = newAd.Phone.Trim(),
                BookingRequired = newAd.Booking,
                Plan = newAd.Plan,
                StartDate = newAd.StartDate!.Value,
                EndDate = newAd.StartDate.Value.AddDays(plan.Days - 1),
                Fee = plan.Price,
                Vat = plan.Vat,
                TotalPaid = plan.Total,
                AwaitingPayment = true   // hidden until it is paid
            };
            db.Advertisements.Add(ad);
            db.SaveChanges();
            return RedirectToAction("Index", new { pay = ad.Id });
        }

        // POST: /HospitalAds/Stop/5   → a paid ad leaves the public page
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Stop(int id)
        {
            var ad = FindMine(id);
            if (ad == null || ad.AwaitingPayment) return NotFound();

            ad.IsCancelled = true;
            db.SaveChanges();
            ShowMessage($"{id} stopped and removed from the public page.");
            return GoBack("/HospitalAds");
        }

        // POST: /HospitalAds/Delete/5   → only an ad that was never paid
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Delete(int id)
        {
            var ad = FindMine(id);
            if (ad == null || !ad.AwaitingPayment) return NotFound();

            db.Advertisements.Remove(ad);
            db.SaveChanges();
            ShowMessage($"Ad {id} was deleted.");
            return GoBack("/HospitalAds");
        }

        // ---------------- Helpers ----------------

        private Advertisement? FindMine(int id)
        {
            int orgId = MyOrgId;
            return db.Advertisements.FirstOrDefault(a => a.Id == id && a.OrganizationId == orgId);
        }

        private HospitalAdsViewModel BuildPage(string? status, NewAdViewModel form, int page = 1)
        {
            int orgId = MyOrgId;
            // AsNoTracking = only for reading. Changes to these ads are never saved.
            var all = db.Advertisements.AsNoTracking().Where(a => a.OrganizationId == orgId).OrderByDescending(a => a.CreatedAt).ToList();
            var rows = string.IsNullOrEmpty(status) ? all : all.Where(a => AdRules.Status(a) == status).ToList();
            return new HospitalAdsViewModel
            {
                HospitalName = db.Organizations.Find(orgId)!.Name,
                All = all,
                Rows = OnePage(rows, page),
                Status = status,
                NewAd = form
            };
        }
    }
}

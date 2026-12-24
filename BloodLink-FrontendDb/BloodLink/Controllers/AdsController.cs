using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The advertisements for the public pages (Ads page + home page).
    //   GET  /api/ads                     all the paid ads
    //   POST /api/ads/{id}/view           count one view
    // The hospital creates and stops its ads in HospitalAdsController.cs.
    public class AdsController : BaseController
    {
        public AdsController(BloodLinkDbContext db) : base(db) { }

        [HttpGet("/api/ads")]
        public IActionResult All()
        {
            var ads = db.Advertisements.Include(a => a.Organization)
                .Where(a => !a.AwaitingPayment)   // unpaid ads are not shown
                .OrderByDescending(a => a.CreatedAt).ToList();
            return Json(ads.Select(ToJson));
        }

        [HttpPost("/api/ads/{id}/view")]
        public IActionResult AddView(int id)
        {
            var ad = db.Advertisements.Find(id);
            if (ad == null) return Error("Ad not found.", 404);
            ad.Views++;
            db.SaveChanges();
            return Json(new { ok = true });
        }

        // The JSON shape used by ads-data.js.
        private object ToJson(Advertisement a)
        {
            int myOrgId = CurrentUser()?.OrganizationId ?? 0;
            return new
            {
                id = a.Id.ToString(),
                owner = a.OrganizationId == myOrgId ? "self" : "other",
                hospital = a.Organization.Name,
                title = a.Title,
                department = a.Department,
                category = a.Category,
                badge = a.Badge ?? "",
                description = a.Description ?? "",
                eventDate = Format.Date(a.EventDate),
                startTime = Format.Time(a.StartTime),
                endTime = Format.Time(a.EndTime),
                location = a.Location ?? "",
                phone = a.Phone ?? "",
                booking = a.BookingRequired,
                plan = a.Plan.ToString().ToLower(),
                startDate = Format.Date(a.StartDate),
                endDate = Format.Date(a.EndDate),
                fee = a.Fee,
                vat = a.Vat,
                paid = a.TotalPaid,
                receipt = "RC-" + a.Id,
                views = a.Views,
                cancelled = a.IsCancelled,
                createdAt = Format.Iso(a.CreatedAt)
            };
        }
    }
}

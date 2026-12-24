using System.Diagnostics;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The public pages. Signing in is not needed.
    //   /             the home page
    //   /Home/Ads     health events: the advertisements that the hospitals paid for
    //   /Home/Report  "Report an issue"
    public class HomeController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public HomeController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // GET: /
        public IActionResult Index()
        {
            var events = LiveEvents();
            return View(new HomeViewModel
            {
                Events = events.Take(3).ToList(),
                EventsCount = events.Count
            });
        }

        // ---------------- Health events ----------------

        // GET: /Home/Ads?search=heart&department=Cardiology&type=Health screening&sort=new&open=5
        // open = the event in the details window
        // english = the English name of an Arabic search word (ads.js finds it, because the data is in English)
        public IActionResult Ads(string? search, string? english, string? department, string? type, string sort = "soon", int? open = null)
        {
            var events = LiveEvents();

            // ---- 1. The filters ----
            IEnumerable<Advertisement> rows = events;
            if (!string.IsNullOrEmpty(department)) rows = rows.Where(a => a.Department == department);
            if (!string.IsNullOrEmpty(type)) rows = rows.Where(a => a.Category == type);
            if (!string.IsNullOrWhiteSpace(search))
                rows = rows.Where(a => Matches(a, search) || (!string.IsNullOrEmpty(english) && Matches(a, english)));

            // ---- 2. The order. The paid plans always stay first ----
            if (sort == "new") rows = rows.OrderByDescending(a => a.Plan).ThenByDescending(a => a.CreatedAt);
            if (sort == "popular") rows = rows.OrderByDescending(a => a.Plan).ThenByDescending(a => a.Views);

            // ---- 3. The details window ----
            var opened = events.FirstOrDefault(a => a.Id == open);
            if (opened != null) CountView(opened);
            if (open != null && opened == null) ShowMessage("This event is no longer available.");

            return View(new EventsViewModel
            {
                Cards = events.Take(8).ToList(),
                Rows = rows.ToList(),
                Total = events.Count,
                Departments = events.Select(a => a.Department).Distinct().Order().ToList(),
                Types = events.Select(a => a.Category).Distinct().Order().ToList(),
                Search = search,
                Department = department,
                Type = type,
                Sort = sort,
                Opened = opened
            });
        }

        // The events that visitors can see: paid, not stopped, and the day of the event is not over.
        // Order: premium, featured, basic. Inside every plan the soonest event is first.
        private List<Advertisement> LiveEvents()
        {
            var today = DateOnly.FromDateTime(DateTime.Now);
            return db.Advertisements.Include(a => a.Organization)
                .Where(a => a.EventDate >= today)
                .ToList()
                .Where(a => AdRules.Status(a) == "Active")
                .OrderByDescending(a => a.Plan).ThenBy(a => a.EventDate).ThenBy(a => a.StartTime)
                .ToList();
        }

        private static bool Matches(Advertisement a, string word)
        {
            string text = $"{a.Title} {a.Department} {a.Category} {a.Organization.Name} {a.Description} {a.Badge} {a.Location}";
            return text.Contains(word.Trim(), StringComparison.OrdinalIgnoreCase);
        }

        // One visitor = one view for every event. The cookie "seenAds" remembers the numbers ("5-12-7")
        // until the browser is closed. The hospital sees the views in its Advertisements page.
        private void CountView(Advertisement ad)
        {
            string seen = Request.Cookies["seenAds"] ?? "";
            if (seen.Split('-').Contains(ad.Id.ToString())) return;

            ad.Views++;
            db.SaveChanges();
            Response.Cookies.Append("seenAds", seen + "-" + ad.Id);
        }

        // ---------------- Report an issue ----------------

        // GET: /Home/Report
        [HttpGet]
        public IActionResult Report()
        {
            var form = new ReportViewModel();
            // The report was just sent (see the end of the POST below) → show "Report sent", not the form.
            if (TempData["ReportId"] is int id) form.Sent = db.Reports.Find(id);
            return View(form);
        }

        // POST: /Home/Report     The admin reads the reports in AdminReportsController.
        [HttpPost]
        [ValidateAntiForgeryToken]
        [RequestSizeLimit(ReportViewModel.MaxFiles * UploadStorage.MaxBytes + 1_000_000)]   // 5 files of 10 MB + the form
        public async Task<IActionResult> Report(ReportViewModel form)
        {
            // ---- 1. Check the form and the files before saving anything ----
            if (form.Files.Count > ReportViewModel.MaxFiles)
                ModelState.AddModelError("Files", $"You can attach up to {ReportViewModel.MaxFiles} files.");
            foreach (var file in form.Files)
            {
                string? problem = UploadStorage.Problem(file, UploadStorage.ReportTypes);
                if (problem != null) ModelState.AddModelError("Files", problem);
            }
            if (!ModelState.IsValid) return View(form);

            // ---- 2. Save the report (so it gets an Id) ----
            var report = new Report
            {
                ReporterId = CurrentUserId == 0 ? null : CurrentUserId,   // null = sent by a guest
                FromName = form.Name.Trim(),
                ReporterRole = form.Role,
                Email = form.Email.Trim(),
                Category = form.Category,
                Related = form.Related.Trim(),
                Title = form.Title.Trim(),
                Body = form.Body.Trim(),
                Priority = form.Priority
            };
            db.Reports.Add(report);
            db.SaveChanges();

            // ---- 3. Save the files: App_Data/uploads/report-7/12/screenshot.png   =   report-<id>/<file id>/<file name> ----
            foreach (var file in form.Files)
            {
                var attachment = new ReportAttachment { ReportId = report.Id, FilePath = "uploading" };
                db.ReportAttachments.Add(attachment);
                db.SaveChanges();   // now the attachment has an Id

                attachment.FilePath = Path.Combine($"report-{report.Id}", attachment.Id.ToString(), UploadStorage.SafeFileName(file.FileName));
                await UploadStorage.Save(env, file, attachment.FilePath);
                db.SaveChanges();
            }

            // ---- 4. Show "Report sent" ----
            TempData["ReportId"] = report.Id;
            return RedirectToAction("Report");
        }

        // ---------------- Errors ----------------

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
        }
    }
}

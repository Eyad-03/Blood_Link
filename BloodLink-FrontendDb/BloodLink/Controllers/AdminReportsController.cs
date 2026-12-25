using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Reports": the messages of the page "Report an issue" (HomeController → Report saves them).
    // The admin reads them and marks them as read. In the database "Resolved" = read.
    public class AdminReportsController : AdminBaseController
    {
        private readonly IWebHostEnvironment env;

        public AdminReportsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // GET: /AdminReports?tab=unread&search=page&open=3&doc=1
        // open = the report on the right side,   doc = the file that is open over the page
        public IActionResult Index(string tab = "unread", string? search = null, int? open = null, int? doc = null, int page = 1)
        {
            var all = db.Reports.Include(r => r.Attachments).ToList();

            var rows = all.Where(r => tab == "read" ? r.Status == ReportStatus.Resolved : r.Status != ReportStatus.Resolved);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(r => Matches(r, search.Trim()));
            var sorted = rows.OrderByDescending(r => r.Priority).ThenByDescending(r => r.CreatedAt).ToList();   // high priority first
            var list = OnePage(sorted, page);

            // Nothing is chosen → show the first report.
            var selected = all.FirstOrDefault(r => r.Id == open) ?? list.FirstOrDefault();
            var file = selected?.Attachments.FirstOrDefault(a => a.Id == doc);

            return View(new AdminReportsViewModel
            {
                Rows = list,
                Unread = all.Count(r => r.Status != ReportStatus.Resolved),
                Read = all.Count(r => r.Status == ReportStatus.Resolved),
                Tab = tab,
                Search = search,
                Selected = selected,
                Document = file == null ? null : new DocumentViewModel
                {
                    Title = Path.GetFileName(file.FilePath),
                    FileName = Path.GetFileName(file.FilePath),
                    From = selected!.FromName,
                    Url = "/Documents/Report/" + file.Id,
                    Exists = System.IO.File.Exists(UploadStorage.FullPath(env, file.FilePath))
                }
            });
        }

        // POST: /AdminReports/MarkRead/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult MarkRead(int id)
        {
            var report = db.Reports.Find(id);
            if (report == null) return NotFound();

            report.IsRead = true;
            report.Status = ReportStatus.Resolved;
            report.ResolvedAt = DateTime.UtcNow;
            LogAdminAction($"Marked report {id} as read", "check", "#13895f");
            db.SaveChanges();

            ShowSuccess($"{id} marked as read.");
            return GoBack("/AdminReports");
        }

        // POST: /AdminReports/MarkUnread/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult MarkUnread(int id)
        {
            var report = db.Reports.Find(id);
            if (report == null) return NotFound();

            report.IsRead = false;
            report.Status = ReportStatus.New;
            report.ResolvedAt = null;
            LogAdminAction($"Marked report {id} as unread", "clock", "#bd7c12");
            db.SaveChanges();

            ShowMessage($"{id} marked as unread.");
            return GoBack("/AdminReports");
        }

        private static bool Matches(Report r, string word)
        {
            string text = $"{r.Id} {r.Title} {r.FromName} {r.Category} {r.Related} {r.Body}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

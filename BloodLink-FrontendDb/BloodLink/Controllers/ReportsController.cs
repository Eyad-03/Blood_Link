using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.Forms;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // POST /api/reports  → "Report an issue" page. Anyone can send a report (with up to 5 files).
    // The admin reads them in AdminPanelController (and opens the files there).
    public class ReportsController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public ReportsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        [HttpPost("/api/reports")]
        [RequestSizeLimit(5 * UploadStorage.MaxBytes + 1_000_000)]   // 5 files of 10 MB + the form
        public async Task<IActionResult> Create([FromForm] ReportForm form)
        {
            // The page sends a form (so it can carry files). An old copy of the page script sends JSON instead.
            if (!Request.HasFormContentType)
                return Error("This page is out of date. Press Ctrl + Shift + R and try again.");

            if (form == null || string.IsNullOrWhiteSpace(form.Title) || string.IsNullOrWhiteSpace(form.Email) || form.Body.Trim().Length < 20)
                return Error("Check the highlighted fields and try again.");

            var report = new Report
            {
                ReporterId = CurrentUserId == 0 ? null : CurrentUserId,   // signed in? link the account
                FromName = form.From.Trim(),
                ReporterRole = form.Role,
                Email = form.Email.Trim(),
                Category = form.Category,
                Related = form.Related,
                Title = form.Title.Trim(),
                Body = form.Body.Trim(),
                Priority = form.Priority == "high" ? ReportPriority.High : form.Priority == "low" ? ReportPriority.Low : ReportPriority.Medium
            };

            // ---- 1. Check the files before saving anything ----
            var files = form.Files.Take(5).ToList();
            foreach (var file in files)
            {
                if (file.Length == 0) return Error($"The file {file.FileName} is empty.");
                if (file.Length > UploadStorage.MaxBytes) return Error($"The file {file.FileName} is larger than 10 MB.");
                string ext = Path.GetExtension(file.FileName).ToLower();
                if (!UploadStorage.ReportTypes.ContainsKey(ext)) return Error($"{file.FileName}: only images, PDF, Word or MP4 files are allowed.");
            }

            // ---- 2. Save the report (so it gets an Id) ----
            foreach (var file in files)
                report.Attachments.Add(new ReportAttachment { FilePath = "uploading" });
            db.Reports.Add(report);
            db.SaveChanges();

            // ---- 3. Save the files: App_Data/uploads/report-7/12/screenshot.png  (report-<id>/<attachment id>/<file name>) ----
            var saved = report.Attachments.ToList();
            for (int i = 0; i < files.Count; i++)
            {
                string relativePath = Path.Combine($"report-{report.Id}", saved[i].Id.ToString(), SafeFileName(files[i].FileName));
                string fullPath = UploadStorage.FullPath(env, relativePath);
                Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
                using (var stream = new FileStream(fullPath, FileMode.Create))
                {
                    await files[i].CopyToAsync(stream);
                }
                saved[i].FilePath = relativePath;
            }
            db.SaveChanges();

            return Json(ToJson(report, env));
        }

        // "../my shot?.png" → "my shot_.png"  (no folders, no strange characters)
        private static string SafeFileName(string name)
        {
            name = Path.GetFileName(name);
            foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            return name.Length > 100 ? name.Substring(name.Length - 100) : name;
        }

        // "InReview" -> "In review"
        public static string StatusText(ReportStatus status)
        {
            return status == ReportStatus.InReview ? "In review" : status.ToString();
        }

        // JSON shape used by admin.js (Attachments must be loaded with .Include).
        // Pass env to find out which files really exist on the disk (old reports only kept the file name).
        public static object ToJson(Report r, IWebHostEnvironment? env = null)
        {
            return new
            {
                id = r.Id.ToString(),
                title = r.Title,
                category = r.Category,
                priority = r.Priority.ToString().ToLower(),
                from = r.FromName,
                role = r.ReporterRole,
                email = r.Email,
                createdAt = Format.Iso(r.CreatedAt),
                status = StatusText(r.Status),
                read = r.IsRead,
                related = r.Related,
                attachments = r.Attachments.Select(a => new
                {
                    id = a.Id,
                    name = Path.GetFileName(a.FilePath),
                    uploaded = env != null && System.IO.File.Exists(UploadStorage.FullPath(env, a.FilePath))
                }),
                body = r.Body,
                response = r.Response ?? ""
            };
        }
    }
}

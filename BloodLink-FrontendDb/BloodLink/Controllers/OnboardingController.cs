using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The verification of a new hospital, before the admin approves it:
    //   1. upload the 3 documents   2. "Send for review"   3. wait for the admin
    // [ActiveHospital] sends every hospital that is not approved to this page.
    [Authorize(Roles = "Hospital")]
    public class OnboardingController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public OnboardingController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // The hospital of the signed-in user, with its documents.
        private Organization? MyHospital()
        {
            int id = CurrentUser()?.OrganizationId ?? 0;
            return db.Organizations.Include(o => o.Documents).FirstOrDefault(o => o.Id == id);
        }

        // GET: /Onboarding
        public IActionResult Index()
        {
            var hospital = MyHospital();
            if (hospital == null) return NotFound();
            if (hospital.Status == OrganizationStatus.Active) return Redirect("/Hospital");   // approved → the dashboard
            return View(hospital);
        }

        // POST: /Onboarding/Upload/12   (12 = the document)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [RequestSizeLimit(100_000_000)]
        public async Task<IActionResult> Upload(int id, IFormFile? file)
        {
            var hospital = MyHospital();
            if (hospital == null || hospital.Status == OrganizationStatus.Active) return Redirect("/Hospital");
            var doc = hospital.Documents.FirstOrDefault(d => d.Id == id);
            if (doc == null) return NotFound();

            // ---- check the file ----
            if (file == null || file.Length == 0) return Fail("Please choose a file.");
            if (file.Length > UploadStorage.MaxBytes) return Fail("The file is larger than 10 MB.");
            string ext = Path.GetExtension(file.FileName).ToLower();
            if (!UploadStorage.AllowedTypes.ContainsKey(ext)) return Fail("Only PDF, JPG or PNG files are allowed.");

            // ---- save it: App_Data/uploads/org-5/doc-12.pdf ----
            string relativePath = Path.Combine($"org-{hospital.Id}", $"doc-{doc.Id}{ext}");
            string fullPath = UploadStorage.FullPath(env, relativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);

            // Remove the old file if the new one has another extension (e.g. .png → .pdf).
            if (doc.FileSizeBytes != null && doc.FilePath != relativePath)
            {
                string oldPath = UploadStorage.FullPath(env, doc.FilePath);
                if (System.IO.File.Exists(oldPath)) System.IO.File.Delete(oldPath);
            }

            using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            doc.FilePath = relativePath;
            doc.FileName = UploadStorage.SafeFileName(file.FileName);
            doc.FileSizeBytes = file.Length;
            doc.UploadedAt = DateTime.UtcNow;
            doc.IsChecked = false;   // a new file must be checked again by the admin
            db.SaveChanges();
            return RedirectToAction("Index");
        }

        // POST: /Onboarding/Submit   ("Send for review")
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Submit()
        {
            var hospital = MyHospital();
            if (hospital == null || hospital.Status == OrganizationStatus.Active) return Redirect("/Hospital");
            if (hospital.Documents.Count == 0 || hospital.Documents.Any(d => d.FileSizeBytes == null))
                return Fail("Please upload all the required documents first.");

            // After a rejection, new documents put the request back in the admin's list.
            hospital.Status = OrganizationStatus.Pending;
            hospital.RejectionReason = null;
            hospital.SubmittedAt = DateTime.UtcNow;
            db.SaveChanges();
            return RedirectToAction("Index");
        }

        // The page shows TempData["Error"] in red.
        private IActionResult Fail(string message)
        {
            TempData["Error"] = message;
            return RedirectToAction("Index");
        }
    }
}

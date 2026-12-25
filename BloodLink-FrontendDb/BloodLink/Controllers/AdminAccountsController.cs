using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Account verification": a new hospital sends 3 documents (OnboardingController).
    // The admin opens them, ticks them, and then activates or rejects the account.
    public class AdminAccountsController : AdminBaseController
    {
        private readonly IWebHostEnvironment env;

        public AdminAccountsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // GET: /AdminAccounts?status=Pending&search=zarqa&open=5&doc=13
        // status = Pending | Active | Rejected | all
        // open   = the account in the window,   doc = the document that is open over the window
        public IActionResult Index(string status = "Pending", string? search = null, int? open = null, int? doc = null, int page = 1)
        {
            var all = db.Organizations.Include(o => o.Documents).ToList();

            var rows = all.Where(o => status == "all" || o.Status.ToString() == status);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(o => Matches(o, search.Trim()));

            // The accounts that wait come first (the oldest one), then the others (the newest one).
            var waiting = rows.Where(o => o.Status == OrganizationStatus.Pending).OrderBy(o => o.RegisteredAt);
            var others = rows.Where(o => o.Status != OrganizationStatus.Pending).OrderByDescending(o => o.RegisteredAt);

            var selected = all.FirstOrDefault(o => o.Id == open);
            var file = selected?.Documents.FirstOrDefault(d => d.Id == doc && d.FileSizeBytes != null);

            return View(new AdminAccountsViewModel
            {
                All = all,
                Rows = OnePage(waiting.Concat(others).ToList(), page),
                Status = status,
                Search = search,
                Selected = selected,
                Document = file == null ? null : new DocumentViewModel
                {
                    Title = file.Name,
                    FileName = file.FileName ?? Path.GetFileName(file.FilePath),
                    From = selected!.Name,
                    Url = "/Documents/Account/" + file.Id,
                    Exists = System.IO.File.Exists(UploadStorage.FullPath(env, file.FilePath))
                }
            });
        }

        // The window has one form with several buttons. Every button sends the form to one of these actions.
        // "note" is the text of the rejection reason.

        // POST: /AdminAccounts/CheckDocument/5?doc=13   → tick / untick one document
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult CheckDocument(int id, int doc, string? note)
        {
            var file = db.OrganizationDocuments.FirstOrDefault(d => d.Id == doc && d.OrganizationId == id && d.FileSizeBytes != null);
            if (file == null) return NotFound();

            file.IsChecked = !file.IsChecked;
            db.SaveChanges();

            TempData["Note"] = note;   // do not lose what the admin wrote
            return GoBack("/AdminAccounts?open=" + id);
        }

        // POST: /AdminAccounts/Activate/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Activate(int id)
        {
            var org = Find(id);
            if (org == null) return NotFound();
            if (org.Status != OrganizationStatus.Pending) return Back(id, "This account was already reviewed.");
            if (org.Documents.Count(d => d.IsChecked) < 3) return Back(id, "Check all three documents first.");

            org.Status = OrganizationStatus.Active;
            org.DecidedAt = DateTime.UtcNow;
            org.RejectionReason = null;
            LogAdminAction($"Activated {org.Name}", "check", "#13895f");
            db.SaveChanges();

            ShowSuccess($"{org.Name} is now active and can sign in.");
            return GoBack("/AdminAccounts?open=" + id);
        }

        // POST: /AdminAccounts/Reject/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Reject(int id, string? note)
        {
            var org = Find(id);
            if (org == null) return NotFound();
            if (org.Status != OrganizationStatus.Pending) return Back(id, "This account was already reviewed.");
            if (string.IsNullOrWhiteSpace(note)) return Back(id, "Write the rejection reason so the organization knows what to fix.");

            org.Status = OrganizationStatus.Rejected;
            org.RejectionReason = note.Trim();
            org.SubmittedAt = null;   // the hospital must upload and send again
            org.DecidedAt = DateTime.UtcNow;
            LogAdminAction($"Rejected {org.Name}", "x", "#d41d3d");
            db.SaveChanges();
            return Back(id, $"{org.Name} was rejected.");
        }

        // POST: /AdminAccounts/Revoke/5   → an active account goes back to "Pending"
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Revoke(int id)
        {
            var org = Find(id);
            if (org == null) return NotFound();
            if (org.Status != OrganizationStatus.Active) return Back(id, "This account is not active.");

            org.Status = OrganizationStatus.Pending;
            foreach (var d in org.Documents) d.IsChecked = false;
            LogAdminAction($"Revoked activation of {org.Name}", "x", "#d41d3d");
            db.SaveChanges();
            return Back(id, $"{org.Name} moved back to pending.");
        }

        // POST: /AdminAccounts/Reopen/5   → a rejected account goes back to "Pending"
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Reopen(int id)
        {
            var org = Find(id);
            if (org == null) return NotFound();
            if (org.Status != OrganizationStatus.Rejected) return Back(id, "This account is not rejected.");

            org.Status = OrganizationStatus.Pending;
            org.RejectionReason = null;
            LogAdminAction($"Reopened {org.Name} for review", "clock", "#bd7c12");
            db.SaveChanges();
            return Back(id, $"{org.Name} moved back to pending.");
        }

        // ---------------- Helpers ----------------

        private Organization? Find(int id)
        {
            return db.Organizations.Include(o => o.Documents).FirstOrDefault(o => o.Id == id);
        }

        // Back to the window with a message.
        private IActionResult Back(int id, string message)
        {
            ShowMessage(message);
            return GoBack("/AdminAccounts?open=" + id);
        }

        private static bool Matches(Organization o, string word)
        {
            string text = $"{o.Id} {o.Name} {o.City} {Format.OrgType(o.Type)} {o.LicenseNumber} {o.Email}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

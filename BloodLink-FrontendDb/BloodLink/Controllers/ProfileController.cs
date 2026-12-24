using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // My profile: my details, my donations and my certificate.
    // Every button on the page is a small form (POST) that comes to one of the actions below.
    [Authorize]
    public class ProfileController : BaseController
    {
        private const string ProfilePage = "/Account/Profile";
        private const int CertificateGoal = 5;   // donations needed to get the certificate

        public ProfileController(BloodLinkDbContext db) : base(db) { }

        // GET: /Account/Profile
        [HttpGet(ProfilePage)]
        public IActionResult Index()
        {
            DonationRules.ReactivateDonors(db);   // maybe my 3 months are over
            var me = CurrentUser()!;
            var page = new ProfileViewModel { FullName = me.FullName, Email = me.Email, Phone = me.Phone, City = me.City };
            LoadPageData(page);
            return View(page);
        }

        // POST: /Profile/Edit   (the "Edit profile" window)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Edit(ProfileViewModel form)
        {
            string email = (form.Email ?? "").Trim().ToLower();
            if (db.Users.Any(u => u.Email == email && u.Id != CurrentUserId))
                ModelState.AddModelError("Email", "Another account already uses this email.");

            if (!ModelState.IsValid)
            {
                form.OpenEdit = true;   // open the window again, with the errors
                LoadPageData(form);
                return View("Index", form);
            }

            var me = CurrentUser()!;
            me.FullName = form.FullName.Trim();
            me.Email = email;
            me.Phone = form.Phone;
            me.City = form.City?.Trim();
            db.SaveChanges();
            await RefreshCookie(me);   // the navbar shows the new name

            ShowMessage("Your details were saved.");
            return Redirect(ProfilePage);
        }

        // POST: /Profile/SetAvailability   (the switch here and on /Donor/Requests)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult SetAvailability(bool available)
        {
            var me = CurrentUser()!;
            if (available && DonationRules.IsResting(me))   // no switching on during the 3 months after a donation
            {
                ShowMessage($"You donated recently. You will be available again on {me.AvailableAgainOn:d MMM yyyy}.");
                return GoBack(ProfilePage);
            }

            me.IsAvailable = available;
            db.SaveChanges();
            ShowMessage(available ? "Your status is now available." : "Your status is now unavailable.");
            return GoBack(ProfilePage);
        }

        // POST: /Profile/AddDonation   (a donation I made myself)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult AddDonation()
        {
            var me = CurrentUser()!;
            if (!me.IsAvailable || DonationRules.IsResting(me))
            {
                ShowMessage("Switch your status to “Available” first.");
                return Redirect(ProfilePage);
            }

            var today = DateOnly.FromDateTime(DateTime.Now);
            db.DonationRecords.Add(new DonationRecord
            {
                OrganizationId = null,              // added by the donor, not by a hospital
                DonorId = me.Id,
                DonorName = me.FullName,
                RecipientName = "Self-reported",
                BloodType = me.BloodType ?? BloodType.OPositive,
                Units = 1,
                DonationDate = today,
                Status = DonationRecordStatus.PendingVerification
            });
            DonationRules.MarkDonated(me, today);   // now not available for 3 months
            db.SaveChanges();

            ShowMessage(CreateCertificate(me) ? "Donation recorded. You earned a certificate!" : "Donation recorded. Thank you!");
            return Redirect(ProfilePage);
        }

        // POST: /Profile/UndoDonation   (only donations I added myself)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult UndoDonation()
        {
            var me = CurrentUser()!;
            var last = db.DonationRecords
                .Where(r => r.DonorId == me.Id && r.OrganizationId == null && r.BloodRequestId == null && r.AppointmentId == null)
                .OrderByDescending(r => r.Id)
                .FirstOrDefault();

            if (last == null)
            {
                ShowMessage("There is no donation you can undo.");
                return Redirect(ProfilePage);
            }

            db.DonationRecords.Remove(last);
            db.SaveChanges();
            DonationRules.Recalculate(me, db);   // maybe the donor is available again
            db.SaveChanges();

            ShowMessage("Last donation removed.");
            return Redirect(ProfilePage);
        }

        // POST: /Profile/GetCertificate   (after 5 donations)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult GetCertificate()
        {
            if (!CreateCertificate(CurrentUser()!))
                ShowMessage($"You need {CertificateGoal} donations to get a certificate.");
            return Redirect(ProfilePage);
        }

        // POST: /Profile/SendCertificate   (we only save who it was sent to)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult SendCertificate()
        {
            var certificate = db.Certificates.FirstOrDefault(c => c.UserId == CurrentUserId);
            if (certificate != null)
            {
                certificate.SentToEmail = CurrentUser()!.Email;
                certificate.SentAt = DateTime.UtcNow;
                db.SaveChanges();
                TempData["ShowCertificate"] = "yes";   // Index.cshtml opens the certificate window
            }
            return Redirect(ProfilePage);
        }

        // ===================== Helpers =====================

        // Creates my certificate once, when I have enough donations. Returns true when it was created now.
        private bool CreateCertificate(User me)
        {
            int count = AppointmentRecords.RealDonations(db).Count(r => r.DonorId == me.Id);
            if (count < CertificateGoal || db.Certificates.Any(c => c.UserId == me.Id)) return false;

            db.Certificates.Add(new Certificate
            {
                UserId = me.Id,
                Code = "BL-" + Guid.NewGuid().ToString("N").Substring(0, 8).ToUpper(),
                DonationCount = count,
                SentToEmail = me.Email,
                SentAt = DateTime.UtcNow
            });
            db.SaveChanges();
            TempData["ShowCertificate"] = "yes";
            return true;
        }

        // Fills the part of the page that is not a form.
        private void LoadPageData(ProfileViewModel page)
        {
            page.Me = CurrentUser()!;
            page.Certificate = db.Certificates.FirstOrDefault(c => c.UserId == CurrentUserId);
            page.Donations = AppointmentRecords.RealDonations(db)
                .Where(r => r.DonorId == CurrentUserId)
                .OrderBy(r => r.DonationDate)
                .Select(r => r.DonationDate)
                .ToList();
        }
    }
}

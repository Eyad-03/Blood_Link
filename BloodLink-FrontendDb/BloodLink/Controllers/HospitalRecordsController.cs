using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Donation verification": the donations that this hospital documented.
    public class HospitalRecordsController : HospitalBaseController
    {
        public HospitalRecordsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalRecords?status=Verified&search=lina&page=2
        // The page opens on the records that wait for Verify.
        public IActionResult Index(string status = "Pending", string? search = null, int page = 1)
        {
            return ShowPage(status, search, page, new NewRecordViewModel());
        }

        // GET: /HospitalRecords/Add   (the page was refreshed after an error) → the normal page
        [HttpGet]
        public IActionResult Add()
        {
            return RedirectToAction("Index");
        }

        // POST: /HospitalRecords/Add
        // The parameter has the same name as HospitalRecordsViewModel.NewRecord, so the form fills it.
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Add(NewRecordViewModel newRecord)
        {
            var type = Format.ParseBlood(newRecord.BloodType);
            if (type == null) ModelState.AddModelError("NewRecord.BloodType", "Please choose a blood type.");
            if (newRecord.Date > Today) ModelState.AddModelError("NewRecord.Date", "The donation date can't be in the future.");
            if (!ModelState.IsValid) return ShowPage("Pending", null, 1, newRecord);

            // If the donor has a BloodLink account with this email, link it
            // (the donation counts on their profile and starts the 3-month rest).
            string donorEmail = newRecord.DonorEmail.Trim().ToLower();
            var donor = db.Users.FirstOrDefault(u => u.Role == UserRole.Donor && u.Email == donorEmail);

            var record = new DonationRecord
            {
                OrganizationId = MyOrgId,
                DonorId = donor?.Id,
                DonorName = newRecord.Donor.Trim(),
                DonorEmail = donorEmail,
                RecipientName = newRecord.Recipient.Trim(),
                RecipientEmail = newRecord.RecipientEmail.Trim().ToLower(),
                BloodType = type!.Value,
                Units = newRecord.Units,
                DonationDate = newRecord.Date!.Value,
                Status = DonationRecordStatus.Verified,
                Notes = newRecord.Notes?.Trim()
            };
            db.DonationRecords.Add(record);
            if (donor != null) DonationRules.MarkDonated(donor, record.DonationDate);
            db.SaveChanges();

            ShowSuccess($"Donation record {record.Id} saved.");
            return RedirectToAction("Index", new { status = "Verified" });   // the new record is already verified
        }

        // POST: /HospitalRecords/Verify/5   (the donation took place)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Verify(int id)
        {
            var record = FindMine(id);
            if (record == null) return NotFound();

            if (record.Appointment?.Status == AppointmentStatus.Approved)
            {
                // The record came from an appointment: it can be verified from the day of the visit.
                if (record.DonationDate > Today)
                {
                    ShowMessage($"This appointment is on {Format.ShortDay(record.DonationDate)}. Verify it after the donor donates.");
                    return GoBack("/HospitalRecords");
                }
                AppointmentRecords.Complete(record.Appointment, addStock: true, db);
            }
            record.Status = DonationRecordStatus.Verified;
            db.SaveChanges();

            ShowSuccess($"{id} verified. You can now print its record.");
            return GoBack("/HospitalRecords");
        }

        // GET: /HospitalRecords/Print/5   (only a verified record)  → a paper page that opens the print window
        public IActionResult Print(int id)
        {
            var record = FindMine(id);
            if (record == null) return NotFound();
            if (record.Status != DonationRecordStatus.Verified)
            {
                ShowMessage("Verify this record first, then you can print it.");
                return RedirectToAction("Index");
            }
            return View(record);
        }

        // ---------------- Helpers ----------------

        // Only the records of my hospital.
        private DonationRecord? FindMine(int id)
        {
            int orgId = MyOrgId;
            return db.DonationRecords.Include(r => r.Appointment).FirstOrDefault(r => r.Id == id && r.OrganizationId == orgId);
        }

        private IActionResult ShowPage(string status, string? search, int page, NewRecordViewModel form)
        {
            int orgId = MyOrgId;
            var all = db.DonationRecords
                .Include(r => r.Appointment)
                .Where(r => r.OrganizationId == orgId)
                .OrderByDescending(r => r.DonationDate).ThenByDescending(r => r.Id)
                .ToList();

            // 1. The search
            var found = all;
            if (!string.IsNullOrWhiteSpace(search)) found = all.Where(r => Matches(r, search.Trim())).ToList();

            // 2. The tab
            var rows = found;
            if (status == "Pending") rows = found.Where(r => r.Status == DonationRecordStatus.PendingVerification).ToList();
            if (status == "Verified") rows = found.Where(r => r.Status == DonationRecordStatus.Verified).ToList();

            // 3. The page. The number must be between 1 and the last page.
            int totalPages = Math.Max(1, (int)Math.Ceiling(rows.Count / (double)HospitalRecordsViewModel.PageSize));
            page = Math.Clamp(page, 1, totalPages);

            return View("Index", new HospitalRecordsViewModel
            {
                All = all,
                Found = found,
                Rows = rows.Skip((page - 1) * HospitalRecordsViewModel.PageSize).Take(HospitalRecordsViewModel.PageSize).ToList(),
                Status = status,
                Search = search,
                Page = page,
                TotalPages = totalPages,
                TotalRows = rows.Count,
                NewRecord = form
            });
        }

        private static bool Matches(DonationRecord r, string word)
        {
            string text = $"{r.Id} {r.DonorName} {r.DonorEmail} {r.RecipientName} {r.RecipientEmail} {Format.Blood(r.BloodType)} {r.Status}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Walk-in donors": a patient asked a donor for blood and chose this hospital.
    // When the donor accepts, the request appears here. There is no booked time.
    //
    // There is no new table. The page reads BloodRequests, and the status means:
    //   Accepted  = the donor is on the way
    //   Completed = the donor donated
    //   Cancelled = the donor didn't come
    public class HospitalWalkInsController : HospitalBaseController
    {
        public HospitalWalkInsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalWalkIns?status=Accepted&search=omar&open=5&answer=missed
        public IActionResult Index(string status = "All", string? search = null, int? open = null, string? answer = null)
        {
            var all = MyWalkIns().ToList();

            // The filters
            var rows = all.Where(r => status == "All" || r.Status.ToString() == status);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(r => Matches(r, search.Trim()));

            return View(new HospitalWalkInsViewModel
            {
                All = all,
                // Donors on the way come first (the most urgent, then who accepted first). Then the newest of the others.
                Rows = rows.Where(r => r.Status == BloodRequestStatus.Accepted).OrderByDescending(r => r.Priority).ThenBy(r => r.RespondedAt)
                    .Concat(rows.Where(r => r.Status != BloodRequestStatus.Accepted).OrderByDescending(r => r.RespondedAt))
                    .ToList(),
                Status = status,
                Search = search,
                Selected = all.FirstOrDefault(r => r.Id == open),
                Answer = answer
            });
        }

        // POST: /HospitalWalkIns/Confirm/5   (the donor came and donated)
        // The donation record waits in "Donation verification" until the hospital presses Verify.
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Confirm(int id)
        {
            var request = MyWalkIns().FirstOrDefault(r => r.Id == id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Accepted)
                ShowMessage("This request is already closed.");
            else if (DonationRules.IsResting(request.Donor))
                ShowMessage($"This donor donated recently and can donate again from {request.Donor.AvailableAgainOn:d MMM yyyy}.");
            else
            {
                DonationRules.CompleteRequest(request, db);
                db.SaveChanges();
                ShowSuccess($"{request.Donor.FullName}'s donation was confirmed. It waits for you in Donation verification.");
            }
            return GoBack("/HospitalWalkIns", closeWindow: true);
        }

        // POST: /HospitalWalkIns/Missed/5   (the donor didn't come)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Missed(int id)
        {
            var request = MyWalkIns().FirstOrDefault(r => r.Id == id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Accepted)
                ShowMessage("This request is already closed.");
            else
            {
                request.Status = BloodRequestStatus.Cancelled;
                db.SaveChanges();
                ShowMessage("Saved. The patient can now ask another donor.");
            }
            return GoBack("/HospitalWalkIns", closeWindow: true);
        }

        // ---------------- Helpers ----------------

        // The requests at my hospital that a donor accepted.
        // RespondedAt is empty when the request was cancelled before the donor answered: not a walk-in.
        private IQueryable<BloodRequest> MyWalkIns()
        {
            int orgId = MyOrgId;
            return db.BloodRequests
                .Include(r => r.Donor)
                .Include(r => r.Recipient)
                .Where(r => r.HospitalId == orgId && r.RespondedAt != null)
                .Where(r => r.Status == BloodRequestStatus.Accepted || r.Status == BloodRequestStatus.Completed || r.Status == BloodRequestStatus.Cancelled);
        }

        private static bool Matches(BloodRequest r, string word)
        {
            string text = $"{r.Id} {r.Donor.FullName} {r.Donor.Phone} {r.Recipient.FullName} {Format.Blood(r.BloodType)}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

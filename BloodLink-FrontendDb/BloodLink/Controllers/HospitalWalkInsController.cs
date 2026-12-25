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
    //   Accepted  = the donor is on the way, or with the doctor (see BloodDraw)
    //   Completed = the donor donated
    //   Cancelled = the donor didn't come
    public class HospitalWalkInsController : HospitalBaseController
    {
        public HospitalWalkInsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalWalkIns?status=Accepted&search=omar&open=5&answer=missed
        public IActionResult Index(string status = "All", string? search = null, int? open = null, string? answer = null, int page = 1)
        {
            var all = MyWalkIns().ToList();
            var model = new HospitalWalkInsViewModel { All = all, Draws = DrawRules.ByRequest(db, MyOrgId), Doctors = DrawRules.Doctors(db, MyOrgId) };

            // The filters
            var rows = all.Where(r => status == "All" || model.GroupOf(r) == status);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(r => Matches(r, search.Trim()));

            // The doctor finished → confirm them first. Then the donors on the way (the most urgent, then who accepted first).
            // Then the newest of the others.
            var sorted = rows.Where(r => r.Status == BloodRequestStatus.Accepted)
                    .OrderByDescending(r => model.GroupOf(r) == "Ready").ThenByDescending(r => r.Priority).ThenBy(r => r.RespondedAt)
                .Concat(rows.Where(r => r.Status != BloodRequestStatus.Accepted).OrderByDescending(r => r.RespondedAt))
                .ToList();
            model.Rows = OnePage(sorted, page);
            model.Status = status;
            model.Search = search;
            model.Selected = all.FirstOrDefault(r => r.Id == open);
            model.Answer = answer;
            return View(model);
        }

        // POST: /HospitalWalkIns/Assign/5   (the donor arrived, and this doctor will draw the blood)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Assign(int id, int? doctorId)
        {
            var request = MyWalkIns().FirstOrDefault(r => r.Id == id);
            if (request == null) return NotFound();
            if (request.Status != BloodRequestStatus.Accepted) return Fail("This request is already closed.");

            string? problem = DrawRules.Assign(db, MyOrgId, doctorId, request.Donor, DrawRules.OfRequest(db, id), requestId: id);
            if (problem != null) return Fail(problem);

            db.SaveChanges();
            ShowMessage($"{request.Donor.FullName} was sent to {db.Users.Find(doctorId)!.FullName}.");
            return GoBack("/HospitalWalkIns", closeWindow: true);
        }

        // POST: /HospitalWalkIns/Confirm/5   (the doctor drew the blood, and the hospital confirms it)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Confirm(int id)
        {
            var request = MyWalkIns().FirstOrDefault(r => r.Id == id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Accepted) return Fail("This request is already closed.");

            var draw = DrawRules.OfRequest(db, id);
            if (!DrawRules.IsDrawn(draw)) return Fail("You can complete it after the doctor finishes the draw.");

            DonationRules.CompleteRequest(request, db, draw);
            db.SaveChanges();
            ShowSuccess($"{request.Donor.FullName}'s donation was confirmed.");
            return GoBack("/HospitalWalkIns", closeWindow: true);
        }

        // POST: /HospitalWalkIns/Missed/5   (the donor didn't come, or the blood couldn't be drawn)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Missed(int id)
        {
            var request = MyWalkIns().FirstOrDefault(r => r.Id == id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Accepted) return Fail("This request is already closed.");
            if (DrawRules.HasStarted(DrawRules.OfRequest(db, id))) return Fail("The doctor already started with this donor.");

            request.Status = BloodRequestStatus.Cancelled;
            db.SaveChanges();
            ShowMessage("Saved. The patient can now ask another donor.");
            return GoBack("/HospitalWalkIns", closeWindow: true);
        }

        // ---------------- Helpers ----------------

        // Something is wrong → back to the window with a message.
        private IActionResult Fail(string message)
        {
            ShowMessage(message);
            return GoBack("/HospitalWalkIns");
        }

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

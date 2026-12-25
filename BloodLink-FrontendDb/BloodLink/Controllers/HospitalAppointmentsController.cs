using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Appointments": donors book a visit, and the hospital answers.
    public class HospitalAppointmentsController : HospitalBaseController
    {
        public HospitalAppointmentsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalAppointments?status=Pending&search=lina&open=5&answer=decline
        // open   = the appointment that is shown in the window
        // answer = "decline" or "cancel": the window also asks for the reason
        public IActionResult Index(string status = "All", string? search = null, int? open = null, string? answer = null, int page = 1)
        {
            int orgId = MyOrgId;
            var all = db.DonationAppointments
                .Include(a => a.Organization)
                .Where(a => a.OrganizationId == orgId)
                .ToList();
            var model = new HospitalAppointmentsViewModel { All = all, Draws = DrawRules.ByAppointment(db, orgId) };

            // The filters
            var rows = all.Where(a => status == "All" || model.GroupOf(a) == status);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(a => Matches(a, search.Trim()));

            // The doctor finished → complete them first. Then the requests that wait for an answer (the nearest date),
            // then the others (the last change).
            var ready = rows.Where(a => model.GroupOf(a) == "Ready").OrderBy(a => a.ConfirmedDate).ThenBy(a => a.ConfirmedTime);
            var waiting = rows.Where(a => a.Status == AppointmentStatus.Pending).OrderBy(a => a.RequestedDate).ThenBy(a => a.RequestedTime);
            var others = rows.Where(a => a.Status != AppointmentStatus.Pending && model.GroupOf(a) != "Ready").OrderByDescending(a => a.UpdatedAt);

            model.Rows = OnePage(ready.Concat(waiting).Concat(others).ToList(), page);
            model.Status = status;
            model.Search = search;
            model.Selected = all.FirstOrDefault(a => a.Id == open);
            model.Doctors = DrawRules.Doctors(db, orgId);
            model.Answer = answer;
            return View(model);
        }

        // The window has one form with several buttons. Every button sends the form to one of these actions.

        // POST: /HospitalAppointments/Approve/5   (also changes the time of a confirmed appointment)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Approve(int id, AppointmentAnswerForm form)
        {
            var a = FindMine(id);
            if (a == null) return NotFound();
            if (a.Status != AppointmentStatus.Pending && a.Status != AppointmentStatus.Approved) return Fail("This appointment is already closed.");
            var draw = DrawRules.OfAppointment(db, id);
            if (DrawRules.WithDoctor(draw) || DrawRules.IsDrawn(draw)) return Fail("The donor is already with the doctor, so the time can't change.");
            if (form.Date == null || form.Time == null) return Fail("Please choose a date and time.");
            if (form.Date < Today) return Fail("The date can't be in the past.");
            if (form.Date.Value.DayOfWeek == DayOfWeek.Friday) return Fail("Fridays are closed. Please choose another day.");

            string word = a.Status == AppointmentStatus.Pending ? "Approved" : "Updated";
            a.Status = AppointmentStatus.Approved;
            a.ConfirmedDate = form.Date;
            a.ConfirmedTime = form.Time;
            a.HospitalNote = form.Note?.Trim();
            a.DeclineReason = null;
            return Save(a, $"{word}. {a.DonorName} will see {Format.ShortDay(form.Date.Value)} at {Format.Hour(form.Time)}.", good: true);
        }

        // POST: /HospitalAppointments/Decline/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Decline(int id, AppointmentAnswerForm form)
        {
            var a = FindMine(id);
            if (a == null) return NotFound();
            if (a.Status != AppointmentStatus.Pending) return Fail("This appointment is already closed.");
            if ((form.Reason ?? "").Trim().Length < 3) return Fail("Please write a short reason for the donor.");

            a.Status = AppointmentStatus.Declined;
            a.DeclineReason = form.Reason!.Trim();
            return Save(a, $"Request {id} declined. The donor was notified.");
        }

        // POST: /HospitalAppointments/Cancel/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Cancel(int id, AppointmentAnswerForm form)
        {
            var a = FindMine(id);
            if (a == null) return NotFound();
            if (a.Status != AppointmentStatus.Approved) return Fail("Only confirmed appointments can be cancelled.");
            if (DrawRules.HasStarted(DrawRules.OfAppointment(db, id))) return Fail("The doctor already started, so this appointment can't be cancelled.");
            if ((form.Reason ?? "").Trim().Length < 3) return Fail("Please write a short reason for the donor.");

            a.Status = AppointmentStatus.Cancelled;
            a.CancelledBy = "hospital";
            a.DeclineReason = form.Reason!.Trim();
            return Save(a, $"Appointment {id} cancelled. The donor was notified.");
        }

        // POST: /HospitalAppointments/Assign/5   → the donor arrived, and this doctor will draw the blood
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Assign(int id, int? doctorId)
        {
            var a = FindMine(id);
            if (a == null) return NotFound();
            if (a.Status != AppointmentStatus.Approved) return Fail("Only confirmed appointments can go to a doctor.");

            var donor = db.Users.Find(a.DonorId)!;
            string? problem = DrawRules.Assign(db, a.OrganizationId, doctorId, donor, DrawRules.OfAppointment(db, id), appointmentId: id);
            if (problem != null) return Fail(problem);

            db.SaveChanges();
            ShowMessage($"{a.DonorName} was sent to {db.Users.Find(doctorId)!.FullName}.");
            return GoBack("/HospitalAppointments", closeWindow: true);
        }

        // POST: /HospitalAppointments/Complete/5   → the doctor drew the blood, and the hospital confirms it
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Complete(int id)
        {
            var a = FindMine(id);
            if (a == null) return NotFound();
            if (a.Status != AppointmentStatus.Approved) return Fail("Only confirmed appointments can be completed.");
            var draw = DrawRules.OfAppointment(db, id);
            if (!DrawRules.IsDrawn(draw)) return Fail("You can complete it after the doctor finishes the draw.");
            int units = draw!.Units!.Value;         // the doctor wrote it
            var date = DrawRules.DayOf(draw);       // the real day, even if the donor came early or late

            a.Status = AppointmentStatus.Completed;

            // 1. The donor rests for 3 months.
            var donor = db.Users.Find(a.DonorId);
            if (donor != null) DonationRules.MarkDonated(donor, date);

            // 2. Save the donation, already verified. It appears in "Donation verification" and on the donor's profile.
            db.DonationRecords.Add(new DonationRecord
            {
                OrganizationId = a.OrganizationId,
                DonorId = a.DonorId,
                DonorName = a.DonorName,
                DonorEmail = (a.DonorEmail ?? donor?.Email)?.ToLower(),   // → this hospital's Donor directory
                RecipientName = "Blood bank stock",
                BloodType = a.BloodType,
                Units = units,
                DonationDate = date,
                Status = DonationRecordStatus.Verified,
                AppointmentId = a.Id,
                Notes = "Appointment " + a.Id
            });

            // 3. Add the units to the blood stock of the hospital.
            var stock = db.BloodInventory.FirstOrDefault(i => i.OrganizationId == a.OrganizationId && i.BloodType == a.BloodType);
            if (stock == null)
            {
                stock = new BloodInventory { OrganizationId = a.OrganizationId, BloodType = a.BloodType, Units = 0 };
                db.BloodInventory.Add(stock);
            }
            stock.Units += units;
            stock.UpdatedAt = DateTime.UtcNow;

            return Save(a, $"{a.DonorName}'s donation was completed. {Format.Units(units)} added to the {Format.Blood(a.BloodType)} stock.", good: true);
        }

        // ---------------- Helpers ----------------

        // Only the appointments of my hospital.
        private DonationAppointment? FindMine(int id)
        {
            int orgId = MyOrgId;
            return db.DonationAppointments.FirstOrDefault(a => a.Id == id && a.OrganizationId == orgId);
        }

        // Something is wrong → back to the window with a message.
        private IActionResult Fail(string message)
        {
            ShowMessage(message);
            return GoBack("/HospitalAppointments");
        }

        // The end of every answer: save it, and the donor sees it the next time they open the site.
        private IActionResult Save(DonationAppointment a, string message, bool good = false)
        {
            a.DonorNotified = false;
            a.UpdatedAt = DateTime.UtcNow;
            db.SaveChanges();

            if (good) ShowSuccess(message);
            else ShowMessage(message);
            return GoBack("/HospitalAppointments", closeWindow: true);
        }

        private static bool Matches(DonationAppointment a, string word)
        {
            string text = $"{a.Id} {a.DonorName} {a.DonorPhone} {a.DonorEmail} {Format.Blood(a.BloodType)}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

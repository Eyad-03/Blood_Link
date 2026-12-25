using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // "Doctors": the hospital creates the accounts of its doctors, edits them and stops them.
    public class HospitalDoctorsController : HospitalBaseController
    {
        private readonly PasswordHasher<User> hasher = new();

        public HospitalDoctorsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalDoctors?search=rana&answer=add      (the empty window)
        // GET: /HospitalDoctors?open=5                      (the window with the details of this doctor)
        public IActionResult Index(string? search = null, int? open = null, string? answer = null, int page = 1)
        {
            var model = LoadPage(search, page);
            if (answer == "add") model.Form = new DoctorForm();

            var doctor = FindMine(open);
            if (doctor != null) model.Form = new DoctorForm { Id = doctor.Id, FullName = doctor.FullName, Email = doctor.Email, Phone = doctor.Phone };
            return View(model);
        }

        // POST: /HospitalDoctors/Save   (a new doctor when Id = 0, or the changes of an old one)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Save([Bind(Prefix = "Form")] DoctorForm form)
        {
            bool isNew = form.Id == 0;
            var doctor = isNew ? new User { Role = UserRole.Doctor, OrganizationId = MyOrgId } : FindMine(form.Id);
            if (doctor == null) return NotFound();

            string email = (form.Email ?? "").Trim().ToLower();
            if (db.Users.Any(u => u.Email == email && u.Id != form.Id))
                ModelState.AddModelError("Form.Email", "An account with this email already exists.");
            if (isNew && string.IsNullOrEmpty(form.Password))
                ModelState.AddModelError("Form.Password", "Please create a password.");

            // Something is wrong → the same page, with the window open and the errors in it.
            if (!ModelState.IsValid)
            {
                var model = LoadPage(null);
                model.Form = form;
                return View("Index", model);
            }

            doctor.FullName = form.FullName.Trim();
            doctor.Email = email;
            doctor.Phone = form.Phone?.Trim();
            if (!string.IsNullOrEmpty(form.Password)) doctor.PasswordHash = hasher.HashPassword(doctor, form.Password);
            if (isNew) db.Users.Add(doctor);
            db.SaveChanges();

            if (isNew) ShowSuccess($"{doctor.FullName} can sign in now.");
            else ShowMessage("The doctor's details were saved.");
            return RedirectToAction("Index");
        }

        // POST: /HospitalDoctors/Stop/5   (the doctor can't sign in any more)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Stop(int id)
        {
            var doctor = FindMine(id);
            if (doctor == null) return NotFound();

            if (DrawRules.OpenDraws(db, MyOrgId).Any(d => d.DoctorId == id))
                ShowMessage("This doctor has donors now. Give them to another doctor first.");
            else
            {
                doctor.Status = AccountStatus.Suspended;
                db.SaveChanges();
                ShowMessage($"{doctor.FullName}'s account was stopped.");
            }
            return GoBack("/HospitalDoctors", closeWindow: true);
        }

        // POST: /HospitalDoctors/TurnOn/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult TurnOn(int id)
        {
            var doctor = FindMine(id);
            if (doctor == null) return NotFound();

            doctor.Status = AccountStatus.Active;
            db.SaveChanges();
            ShowMessage($"{doctor.FullName}'s account is active again.");
            return GoBack("/HospitalDoctors", closeWindow: true);
        }

        // ---------------- Helpers ----------------

        // Only a doctor of my hospital.
        private User? FindMine(int? id)
        {
            int orgId = MyOrgId;
            return db.Users.FirstOrDefault(u => u.Id == id && u.OrganizationId == orgId && u.Role == UserRole.Doctor);
        }

        private HospitalDoctorsViewModel LoadPage(string? search, int page = 1)
        {
            int orgId = MyOrgId;
            var open = DrawRules.OpenDraws(db, orgId);
            var month = new DateTime(DateTime.Now.Year, DateTime.Now.Month, 1).ToUniversalTime();
            var drawn = db.BloodDraws.Where(d => d.OrganizationId == orgId && d.Status == DrawStatus.Drawn && d.FinishedAt >= month).ToList();

            var all = db.Users.Where(u => u.OrganizationId == orgId && u.Role == UserRole.Doctor).ToList()
                .Select(u => new DoctorRow { Doctor = u, DonorsNow = open.Count(d => d.DoctorId == u.Id), ThisMonth = drawn.Count(d => d.DoctorId == u.Id) })
                .OrderByDescending(r => r.Active).ThenBy(r => r.Doctor.FullName)
                .ToList();

            string word = (search ?? "").Trim();
            var found = all.Where(r => $"{r.Doctor.FullName} {r.Doctor.Email} {r.Doctor.Phone}".Contains(word, StringComparison.OrdinalIgnoreCase)).ToList();
            return new HospitalDoctorsViewModel
            {
                All = all,
                Rows = OnePage(found, page),
                Search = search
            };
        }
    }
}

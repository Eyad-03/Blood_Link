using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace BloodLink.Controllers
{
    // The pages of the doctor who draws the blood.
    //   1. The hospital assigns a donor → the donor appears in "My donors".
    //   2. Start → the doctor is drawing the blood.
    //   3. Finish (how many units) or Couldn't draw (why) → the hospital sees the result
    //      and only then it can complete the donation.
    // The doctor sees only the donors that were assigned to him or her.
    [Authorize(Roles = "Doctor")]
    public class DoctorController : BaseController
    {
        private readonly PasswordHasher<User> hasher = new();

        public DoctorController(BloodLinkDbContext db) : base(db) { }

        // This runs before every action: the pages work only while the hospital is active on BloodLink.
        public override void OnActionExecuting(ActionExecutingContext context)
        {
            int? orgId = CurrentUser()?.OrganizationId;
            if (db.Organizations.Any(o => o.Id == orgId && o.Status == OrganizationStatus.Active)) return;

            ShowMessage("Your hospital's account is not active now.");
            context.Result = Redirect("/Account/Profile");   // this page works for every account
        }

        // This runs after every action. When the action shows a page, we add the data of the sidebar.
        public override void OnActionExecuted(ActionExecutedContext context)
        {
            if (context.Result is not ViewResult) return;

            ViewBag.Sidebar = new DoctorSidebar
            {
                HospitalName = db.Organizations.Find(CurrentUser()!.OrganizationId)?.Name ?? "",
                Donors = MyDraws().Count(d => d.IsActive && DrawRules.WithDoctor(d))
            };
        }

        // ===================== My donors =====================

        // GET: /Doctor?open=5&answer=finish
        // open = the donor in the window,   answer = "finish" (units and note) or "fail" (the reason)
        public IActionResult Index(int? open = null, string? answer = null)
        {
            var mine = MyDraws();
            var today = DateOnly.FromDateTime(DateTime.Now);
            var done = mine.Where(d => d.FinishedAt != null).OrderByDescending(d => d.FinishedAt).ToList();
            var drawn = done.Where(d => d.Status == DrawStatus.Drawn).ToList();

            return View(new DoctorHomeViewModel
            {
                Current = mine.FirstOrDefault(d => d.IsActive && d.Status == DrawStatus.Drawing),
                // Urgent donors come first, then who was assigned first.
                Waiting = mine.Where(d => d.IsActive && d.Status == DrawStatus.Assigned)
                    .OrderByDescending(d => d.Priority).ThenBy(d => d.AssignedAt).ToList(),
                Finished = done.Where(d => DrawRules.DayOf(d) == today).ToList(),
                DrawnToday = drawn.Count(d => DrawRules.DayOf(d) == today),
                DrawnThisMonth = drawn.Count(d => DrawRules.DayOf(d).Year == today.Year && DrawRules.DayOf(d).Month == today.Month),
                Selected = mine.FirstOrDefault(d => d.Id == open),
                Answer = answer
            });
        }

        // POST: /Doctor/Start/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Start(int id)
        {
            var mine = MyDraws();
            var draw = mine.FirstOrDefault(d => d.Id == id);
            if (draw == null) return NotFound();

            if (!draw.IsActive || draw.Status != DrawStatus.Assigned)
                ShowMessage("This donor is not waiting any more.");
            else if (mine.Any(d => d.IsActive && d.Status == DrawStatus.Drawing))
                ShowMessage("Finish the current donor first.");
            else
            {
                draw.Status = DrawStatus.Drawing;
                draw.StartedAt = DateTime.UtcNow;
                db.SaveChanges();
                ShowMessage($"You started with {draw.DonorName}.");
            }
            return RedirectToAction("Index");
        }

        // POST: /Doctor/Finish/5   (also corrects the result, until the hospital completes the donation)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Finish(int id, int? units, string? note)
        {
            var draw = MyDraws().FirstOrDefault(d => d.Id == id);
            if (draw == null) return NotFound();

            if (!draw.IsActive || !DrawRules.HasStarted(draw))
            {
                ShowMessage("This donor's draw is already closed.");
                return RedirectToAction("Index");
            }
            if (units == null || units < 1 || units > DrawRules.MaxUnits)
            {
                ShowMessage("Please choose how many units were taken.");
                return RedirectToAction("Index", new { open = id, answer = "finish" });
            }

            draw.Status = DrawStatus.Drawn;
            draw.Units = units;
            draw.Note = ShortNote(note);
            draw.FinishedAt ??= DateTime.UtcNow;   // a correction keeps the first time
            db.SaveChanges();
            ShowSuccess($"Saved. The hospital can now complete {draw.DonorName}'s donation.");
            return RedirectToAction("Index");
        }

        // POST: /Doctor/Fail/5   ("Couldn't draw")
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Fail(int id, string? note)
        {
            var draw = MyDraws().FirstOrDefault(d => d.Id == id);
            if (draw == null) return NotFound();

            if (!draw.IsActive || !DrawRules.WithDoctor(draw))
            {
                ShowMessage("This donor's draw is already closed.");
                return RedirectToAction("Index");
            }
            if ((note ?? "").Trim().Length < 3)
            {
                ShowMessage("Please write a short reason for the hospital.");
                return RedirectToAction("Index", new { open = id, answer = "fail" });
            }

            draw.Status = DrawStatus.Failed;
            draw.Note = ShortNote(note);
            draw.FinishedAt = DateTime.UtcNow;
            db.SaveChanges();
            ShowMessage("Saved. The hospital was told.");
            return RedirectToAction("Index");
        }

        // ===================== My history =====================

        // GET: /Doctor/History?page=2
        public IActionResult History(int page = 1)
        {
            var done = MyDraws().Where(d => d.FinishedAt != null).OrderByDescending(d => d.FinishedAt).ToList();
            int size = DoctorHistoryViewModel.PageSize;
            int totalPages = Math.Max(1, (int)Math.Ceiling(done.Count / (double)size));
            page = Math.Clamp(page, 1, totalPages);

            return View(new DoctorHistoryViewModel
            {
                Rows = done.Skip((page - 1) * size).Take(size).ToList(),
                Total = done.Count,
                Drawn = done.Count(d => d.Status == DrawStatus.Drawn),
                Units = done.Where(d => d.Status == DrawStatus.Drawn).Sum(d => d.Units ?? 0),
                Page = page,
                TotalPages = totalPages
            });
        }

        // ===================== My account =====================

        // GET: /Doctor/Account
        [HttpGet]
        public IActionResult Account()
        {
            var me = CurrentUser()!;
            return View(new DoctorAccountViewModel { FullName = me.FullName, Phone = me.Phone });
        }

        // POST: /Doctor/Account
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Account(DoctorAccountViewModel form)
        {
            var me = CurrentUser()!;
            bool newPassword = !string.IsNullOrEmpty(form.NewPassword);

            if (newPassword && hasher.VerifyHashedPassword(me, me.PasswordHash, form.CurrentPassword ?? "") == PasswordVerificationResult.Failed)
                ModelState.AddModelError("CurrentPassword", "The current password is not correct.");
            if (!ModelState.IsValid) return View(form);

            me.FullName = form.FullName.Trim();
            me.Phone = form.Phone?.Trim();
            if (newPassword) me.PasswordHash = hasher.HashPassword(me, form.NewPassword!);
            db.SaveChanges();
            await RefreshCookie(me);   // the top bar shows the new name

            ShowMessage("Your details were saved.");
            return RedirectToAction("Account");
        }

        // ===================== The bell =====================

        // GET: /Doctor/Notifications   (notifications.js asks for the list every minute, so it returns JSON)
        public IActionResult Notifications()
        {
            var items = MyDraws()
                .Where(d => d.IsActive && d.Status == DrawStatus.Assigned)
                .OrderByDescending(d => d.AssignedAt)
                .Select(d => new NotificationItem
                {
                    // The time is in the id: the same donor can be assigned again.
                    Id = $"draw-{d.Id}-{d.AssignedAt.Ticks}", Icon = "🩸", Tone = d.Priority == RequestPriority.Urgent ? "red" : "amber",
                    Title = $"New donor: {d.DonorName}",
                    Text = $"{Format.Blood(d.BloodType)} · {(d.AppointmentId != null ? "Booked visit" : "Walk-in")}",
                    Time = Format.Iso(d.AssignedAt),
                    Href = $"/Doctor?open={d.Id}"
                });
            return Json(items);
        }

        // ===================== Helpers =====================

        // Only the donors that were assigned to me.
        private List<BloodDraw> MyDraws()
        {
            int me = CurrentUserId;
            return DrawRules.WithDetails(db).Where(d => d.DoctorId == me).ToList();
        }

        // An empty note is saved as null, and a long one is cut (the column has 300 letters).
        private static string? ShortNote(string? note)
        {
            note = (note ?? "").Trim();
            if (note == "") return null;
            return note.Length > 300 ? note[..300] : note;
        }
    }
}

using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // "Users": donors, recipients, hospitals and centers.
    // The admin can suspend a donor or a recipient who breaks the rules.
    public class AdminUsersController : AdminBaseController
    {
        public AdminUsersController(BloodLinkDbContext db) : base(db) { }

        // GET: /AdminUsers?role=donor&search=lina&open=5
        // role = all | donor | hospital | center | suspended,   open = the user in the window
        public IActionResult Index(string role = "all", string? search = null, int? open = null, int page = 1)
        {
            var all = AllUsers();
            var rows = all.Where(u => IsInTab(u, role));
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(u => Matches(u, search.Trim()));

            var model = new AdminUsersViewModel
            {
                All = all,
                Rows = OnePage(rows.OrderByDescending(u => u.JoinedAt).ToList(), page),
                Role = role,
                Search = search
            };

            var user = FindUser(open);
            if (user != null)
            {
                model.Selected = user;
                model.Donations = db.DonationRecords.Count(r => r.DonorId == user.Id);
                model.Reports = db.Reports.Where(r => r.ReporterId == user.Id || r.Email == user.Email).OrderByDescending(r => r.CreatedAt).ToList();
            }
            return View(model);
        }

        // POST: /AdminUsers/Suspend/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Suspend(int id, string? note)
        {
            var user = FindUser(id);
            if (user == null) return NotFound();
            if (string.IsNullOrWhiteSpace(note))
            {
                ShowMessage("Write the suspension reason so it is on record.");
                return GoBack("/AdminUsers?open=" + id);
            }

            user.Status = AccountStatus.Suspended;
            user.SuspendReason = note.Trim();
            user.SuspendedAt = DateTime.UtcNow;
            LogAdminAction($"Suspended {user.FullName}", "x", "#d41d3d");
            db.SaveChanges();

            ShowMessage($"{user.FullName} was suspended.");
            return GoBack("/AdminUsers?open=" + id);
        }

        // POST: /AdminUsers/Reactivate/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Reactivate(int id)
        {
            var user = FindUser(id);
            if (user == null) return NotFound();

            user.Status = AccountStatus.Active;
            user.SuspendReason = null;
            user.SuspendedAt = null;
            LogAdminAction($"Reactivated {user.FullName}", "check", "#13895f");
            db.SaveChanges();

            ShowSuccess($"{user.FullName} is active again.");
            return GoBack("/AdminUsers?open=" + id);
        }

        // ---------------- Helpers ----------------

        // Only donors and recipients can be opened and suspended here.
        private User? FindUser(int? id)
        {
            return db.Users.FirstOrDefault(u => u.Id == id && (u.Role == UserRole.Donor || u.Role == UserRole.Recipient));
        }

        // The table shows people and organizations together, so we copy both to the same class (UserRow).
        private List<UserRow> AllUsers()
        {
            var rows = new List<UserRow>();
            foreach (var u in db.Users.Where(u => u.Role == UserRole.Donor || u.Role == UserRole.Recipient))
                rows.Add(new UserRow
                {
                    Id = u.Id,
                    Name = u.FullName,
                    Email = u.Email,
                    Phone = u.Phone ?? "",
                    City = u.City ?? "—",
                    BloodType = u.Role == UserRole.Donor ? Format.Blood(u.BloodType) : "",
                    Role = u.Role == UserRole.Donor ? "donor" : "recipient",
                    RoleText = u.Role.ToString(),
                    Status = u.Status.ToString(),
                    JoinedAt = u.CreatedAt,
                    LastActiveAt = u.LastActiveAt
                });
            foreach (var o in db.Organizations)
                rows.Add(new UserRow
                {
                    Id = o.Id,
                    Name = o.Name,
                    Email = o.Email ?? "—",
                    Phone = o.Phone ?? "",
                    City = o.City,
                    Role = o.Type == OrganizationType.Hospital ? "hospital" : "center",
                    RoleText = Format.OrgType(o.Type),
                    Status = o.Status.ToString(),
                    JoinedAt = o.RegisteredAt
                });
            return rows;
        }

        // The view also uses it, to write the number on every tab.
        public static bool IsInTab(UserRow u, string role)
        {
            if (role == "all") return true;
            if (role == "suspended") return u.Status == "Suspended";
            return u.Role == role;
        }

        private static bool Matches(UserRow u, string word)
        {
            string text = $"{u.Id} {u.Name} {u.Email} {u.City} {u.BloodType} {u.Phone} {u.RoleText}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

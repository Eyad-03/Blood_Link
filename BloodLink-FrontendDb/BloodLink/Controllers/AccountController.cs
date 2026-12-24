using System.Security.Claims;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // Sign in, sign up, sign out and the profile page.
    //
    // How a form works in MVC (Login is a good example):
    //   1. GET  /Account/Login → shows the empty form.
    //   2. The user presses "Sign in" → the browser sends the form: POST /Account/Login.
    //   3. ASP.NET fills LoginViewModel with the fields and checks the rules (ModelState).
    //   4. Something is wrong → return View(form): the same page again, with the errors.
    //      Everything is fine → sign in and redirect to another page.
    //
    // How the cookie works:
    //   SignIn() makes an encrypted cookie with the user's id, name, email and role.
    //   The browser sends it with every request, so [Authorize] knows who the user is.
    public class AccountController : BaseController
    {
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;
        private readonly PasswordHasher<User> hasher = new();

        public AccountController(BloodLinkDbContext db, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.config = config;
            this.httpFactory = httpFactory;
        }

        // ===================== Login =====================

        // GET: /Account/Login
        [HttpGet]
        public IActionResult Login(string? returnUrl)
        {
            return View(new LoginViewModel { ReturnUrl = returnUrl });
        }

        // POST: /Account/Login
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Login(LoginViewModel form)
        {
            if (!ModelState.IsValid) return View(form);

            string email = form.Email.Trim().ToLower();
            var user = db.Users.FirstOrDefault(u => u.Email == email);

            // Same message for "wrong email" and "wrong password" (safer).
            if (user == null || hasher.VerifyHashedPassword(user, user.PasswordHash, form.Password) == PasswordVerificationResult.Failed)
            {
                ModelState.AddModelError("", "Incorrect email or password.");
                return View(form);
            }
            if (user.Status == AccountStatus.Suspended)
            {
                ModelState.AddModelError("", "Your account is suspended. Please contact BloodLink support.");
                return View(form);
            }

            await SignIn(user, form.RememberMe);
            return RedirectAfterLogin(user, form.ReturnUrl);
        }

        // ===================== Register =====================

        // GET: /Account/Register
        [HttpGet]
        public IActionResult Register()
        {
            return View(new RegisterViewModel());
        }

        // POST: /Account/Register
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Register(RegisterViewModel form)
        {
            CheckRoleFields(form);

            string email = (form.Email ?? "").Trim().ToLower();
            if (db.Users.Any(u => u.Email == email))
                ModelState.AddModelError("Email", "An account with this email already exists.");

            if (!ModelState.IsValid) return View(form);

            var user = new User { FullName = form.FullName.Trim(), Email = email, Status = AccountStatus.Active };
            SetRole(user, form);   // donor / requester / hospital

            // Never save the password itself, only its hash.
            user.PasswordHash = hasher.HashPassword(user, form.Password);

            return await SaveNewUser(user);
        }

        // ===================== Google =====================
        // 1. Google shows its button (google-auth.js) and the user picks an account.
        // 2. Google gives the page a "credential" (a token), and the page posts the form with it.
        // 3. We ask Google "is this token real?" → CheckGoogleToken.
        // 4. Email found → sign in.  Not found → create the account (Register page only).

        // POST: /Account/GoogleLogin   (the Google button of the Login page)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> GoogleLogin(string credential, string? returnUrl)
        {
            ModelState.Clear();   // the email and password boxes are empty, and that is fine here
            var form = new LoginViewModel { ReturnUrl = returnUrl };

            var google = await CheckGoogleToken(credential);
            if (google == null)
            {
                ModelState.AddModelError("", "Google sign-in failed. Please try again.");
                return View("Login", form);
            }

            string email = google.email!.Trim().ToLower();
            var user = db.Users.FirstOrDefault(u => u.Email == email);
            if (user == null)
            {
                ModelState.AddModelError("", "No BloodLink account uses this Google email. Please create an account first.");
                return View("Login", form);
            }
            if (user.Status == AccountStatus.Suspended)
            {
                ModelState.AddModelError("", "Your account is suspended. Please contact BloodLink support.");
                return View("Login", form);
            }

            await SignIn(user, rememberMe: true);
            return RedirectAfterLogin(user, returnUrl);
        }

        // POST: /Account/GoogleRegister   (the Google button of the Register page)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> GoogleRegister(RegisterViewModel form, string credential)
        {
            ModelState.Clear();      // Google gives us the name and email, and no password is needed
            CheckRoleFields(form);   // but we still need the role details
            if (!ModelState.IsValid) return View("Register", form);

            var google = await CheckGoogleToken(credential);
            if (google == null)
            {
                ModelState.AddModelError("", "Google sign-in failed. Please try again.");
                return View("Register", form);
            }

            string email = google.email!.Trim().ToLower();
            var user = db.Users.FirstOrDefault(u => u.Email == email);

            // The account already exists → just sign in.
            if (user != null)
            {
                if (user.Status == AccountStatus.Suspended)
                {
                    ModelState.AddModelError("", "Your account is suspended. Please contact BloodLink support.");
                    return View("Register", form);
                }
                await SignIn(user, rememberMe: true);
                return RedirectAfterLogin(user, null);
            }

            user = new User
            {
                FullName = string.IsNullOrWhiteSpace(google.name) ? email.Split('@')[0] : google.name,
                Email = email,
                Status = AccountStatus.Active
            };
            SetRole(user, form);

            // Google users sign in with Google, so they get a random password nobody knows.
            user.PasswordHash = hasher.HashPassword(user, Guid.NewGuid().ToString());

            return await SaveNewUser(user);
        }

        // ===================== Logout, my page, profile =====================

        // POST: /Account/Logout   (the form is in Views/Shared/_CurrentUser.cshtml)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Logout()
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return RedirectToAction("Index", "Home");
        }

        // GET: /Account/MyPage   → opens the first page of the user's role.
        // ASP.NET also sends users here when they open a page of another role (Program.cs → AccessDeniedPath).
        [Authorize]
        public IActionResult MyPage()
        {
            if (User.IsInRole("Donor")) return RedirectToAction("Requests", "Donor");
            if (User.IsInRole("Recipient")) return RedirectToAction("Search", "Donor");
            if (User.IsInRole("Hospital")) return RedirectToAction("Index", "Hospital");
            if (User.IsInRole("ConferenceSupervisor")) return RedirectToAction("Index", "Conference");
            return RedirectToAction("Index", "Admin");
        }

        // GET: /Account/Profile
        [Authorize]
        public IActionResult Profile()
        {
            return View();
        }

        // ===================== Helpers (private = not pages) =====================

        // Creates the cookie. From now on the user is signed in.
        private async Task SignIn(User user, bool rememberMe)
        {
            user.LastActiveAt = DateTime.UtcNow;
            db.SaveChanges();

            // Claims = what we want to remember about the user inside the cookie.
            var claims = new List<Claim>
            {
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Name, user.FullName),
                new Claim(ClaimTypes.Email, user.Email),
                new Claim(ClaimTypes.Role, user.Role.ToString())   // used by [Authorize(Roles = "...")]
            };
            var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);

            // IsPersistent = keep the cookie after the browser is closed.
            await HttpContext.SignInAsync(new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = rememberMe });
        }

        // Back to the page that asked for the login, or to the first page of the user's role.
        private IActionResult RedirectAfterLogin(User user, string? returnUrl)
        {
            // IsLocalUrl = the address is inside our site (never send users to another site).
            if (Url.IsLocalUrl(returnUrl)) return Redirect(returnUrl);
            return RedirectToAction("MyPage");
        }

        // Saves the new account, signs it in and shows the "Welcome" message on the Register page.
        private async Task<IActionResult> SaveNewUser(User user)
        {
            db.Users.Add(user);
            db.SaveChanges();
            await SignIn(user, rememberMe: true);

            // TempData lives until the next page only. Register.cshtml reads it.
            TempData["NewUserName"] = user.FullName;
            return RedirectToAction("Register");
        }

        // The rules that depend on the role, and the Terms checkbox.
        private void CheckRoleFields(RegisterViewModel form)
        {
            if (form.Role == "requester")
            {
                if (string.IsNullOrEmpty(form.RequiredBloodType)) ModelState.AddModelError("RequiredBloodType", "Please choose the required blood type.");
                if (string.IsNullOrEmpty(form.RequestCity)) ModelState.AddModelError("RequestCity", "Please choose a city for the request.");
            }
            if (form.Role == "hospital")
            {
                if (string.IsNullOrWhiteSpace(form.InstitutionName)) ModelState.AddModelError("InstitutionName", "Please enter the institution name.");
                else if (form.InstitutionName.Trim().Length < 3) ModelState.AddModelError("InstitutionName", "That name looks too short.");
                if (string.IsNullOrEmpty(form.InstitutionCity)) ModelState.AddModelError("InstitutionCity", "Please choose the institution city.");
            }
            if (!form.Agree) ModelState.AddModelError("Agree", "Please agree to the Terms and Privacy Policy to continue.");
        }

        // Fills the role part of a new user (used by Register and by Google sign-up).
        private static void SetRole(User user, RegisterViewModel form)
        {
            if (form.Role == "requester")
            {
                // Needs blood
                user.Role = UserRole.Recipient;
                user.BloodType = Format.ParseBlood(form.RequiredBloodType);
                user.City = form.RequestCity;
            }
            else if (form.Role == "hospital")
            {
                // A hospital account = a new organization (waiting for the admin) + a staff user.
                var org = new Organization
                {
                    Name = form.InstitutionName!.Trim(),
                    City = form.InstitutionCity ?? "",
                    Email = user.Email,
                    ContactPerson = user.FullName,
                    Status = OrganizationStatus.Pending
                };
                // The three documents the hospital must upload and the admin must check.
                org.Documents.Add(new OrganizationDocument { Name = "Ministry of Health operating license", FilePath = "not-uploaded-yet" });
                org.Documents.Add(new OrganizationDocument { Name = "Registration certificate", FilePath = "not-uploaded-yet" });
                org.Documents.Add(new OrganizationDocument { Name = "Authorized representative ID", FilePath = "not-uploaded-yet" });

                user.Role = UserRole.Hospital;
                user.City = org.City;
                user.Organization = org;
            }
            else
            {
                user.Role = UserRole.Donor;
                user.IsAvailable = true;
            }
        }

        // Asks Google if the token is real. Returns the Google account, or null when the token is not good.
        private async Task<GoogleAccount?> CheckGoogleToken(string? credential)
        {
            string clientId = config["Google:ClientId"] ?? "";
            if (clientId == "" || string.IsNullOrEmpty(credential)) return null;

            var http = httpFactory.CreateClient();
            var answer = await http.GetAsync("https://oauth2.googleapis.com/tokeninfo?id_token=" + Uri.EscapeDataString(credential));
            if (!answer.IsSuccessStatusCode) return null;

            // The token must be made for OUR app (aud = our Client ID) and the email must be verified.
            var google = await answer.Content.ReadFromJsonAsync<GoogleAccount>();
            if (google == null || google.aud != clientId || google.email_verified != "true" || string.IsNullOrEmpty(google.email)) return null;
            return google;
        }

        // The fields we read from Google's answer (names must match Google's JSON).
        private class GoogleAccount
        {
            public string? aud { get; set; }             // which app the token is for
            public string? email { get; set; }
            public string? email_verified { get; set; }  // "true" or "false"
            public string? name { get; set; }
        }
    }
}

using System.Security.Claims;
using BloodLink.Data;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace BloodLink.Controllers
{
    // The controllers that use the database inherit from this class.
    // It is a normal MVC Controller. It gives:
    //   db              → the database
    //   CurrentUserId   → the id of the signed-in user (read from the sign-in cookie)
    //   CurrentUser()   → the signed-in user from the database
    //   ShowMessage(...) → a small message on the next page (Views/Shared/_Message.cshtml)
    //   ShowSuccess(...) → the same message, with a small animation
    //   GoBack(...)     → back to the page the user came from
    //   SignIn(...)     → creates the sign-in cookie
    //   Error(...)      → for JavaScript only: { "message": "..." } with a status code
    public abstract class BaseController : Controller
    {
        protected readonly BloodLinkDbContext db;

        protected BaseController(BloodLinkDbContext db)
        {
            this.db = db;
        }

        // The user id saved inside the sign-in cookie (0 when nobody is signed in).
        protected int CurrentUserId
        {
            get
            {
                string? value = User.FindFirstValue(ClaimTypes.NameIdentifier);
                return int.TryParse(value, out int id) ? id : 0;
            }
        }

        // Loads the signed-in user from the database (null when nobody is signed in).
        protected User? CurrentUser()
        {
            if (CurrentUserId == 0) return null;
            return db.Users.Find(CurrentUserId);
        }

        // TempData lives until the next page only. _Message.cshtml reads it and shows it.
        protected void ShowMessage(string text)
        {
            TempData["Message"] = text;
        }

        // A message with the small "drops" animation (the layouts of the dashboards read it).
        protected void ShowSuccess(string text)
        {
            ShowMessage(text);
            TempData["Celebrate"] = "yes";
        }

        // After a button (POST) we go back to the same page, with the same filters.
        // "Referer" = the address of the page that sent the form. Missing? Use the other page.
        // closeWindow: the page had a window open (?open=5&answer=decline) → remove these words, so it stays closed.
        protected IActionResult GoBack(string otherPage, bool closeWindow = false)
        {
            string from = Request.Headers.Referer.ToString();
            if (!Uri.TryCreate(from, UriKind.Absolute, out var page) || page.Host != Request.Host.Host || !Url.IsLocalUrl(page.PathAndQuery))
                return Redirect(otherPage);
            if (!closeWindow) return Redirect(page.PathAndQuery);

            var filters = QueryHelpers.ParseQuery(page.Query);
            foreach (string word in new[] { "open", "doc", "answer", "help", "chat" }) filters.Remove(word);
            return Redirect(QueryHelpers.AddQueryString(page.AbsolutePath, filters));
        }

        // ---------------- The pages of a table ----------------

        protected const int RowsPerPage = 8;

        // Returns only the rows of one page (8 rows), and saves the numbers for Views/Shared/_Pager.cshtml.
        // The view writes <partial name="_Pager" /> under the table.
        protected List<T> OnePage<T>(List<T> rows, int page)
        {
            // The number must be between 1 and the last page.
            int totalPages = Math.Max(1, (int)Math.Ceiling(rows.Count / (double)RowsPerPage));
            page = Math.Clamp(page, 1, totalPages);

            int skip = (page - 1) * RowsPerPage;
            var onePage = rows.Skip(skip).Take(RowsPerPage).ToList();

            ViewBag.Pager = new PagerViewModel
            {
                // After a form with an error the address is the one of the form, so use the page "Index".
                Address = HttpMethods.IsGet(Request.Method) ? Request.Path.ToString() : Url.Action("Index")!,
                Page = page,
                TotalPages = totalPages,
                TotalRows = rows.Count,
                From = skip + 1,
                To = skip + onePage.Count
            };
            // The links that open or close a window use it, so the user stays on the same page.
            ViewBag.Page = page > 1 ? page : (int?)null;
            return onePage;
        }

        // Creates the cookie. From now on the user is signed in.
        protected async Task SignIn(User user, bool rememberMe)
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

        // The user changed the name or the email → write the new ones in the cookie (the navbar reads them).
        protected async Task RefreshCookie(User user)
        {
            var current = await HttpContext.AuthenticateAsync();
            await SignIn(user, rememberMe: current.Properties?.IsPersistent == true);
        }

        // Error answer for JavaScript. The JavaScript shows "message" to the user.
        //   400 = wrong data, 401 = not signed in, 403 = not allowed, 404 = not found, 409 = already exists
        protected JsonResult Error(string message, int statusCode = 400)
        {
            return new JsonResult(new { message }) { StatusCode = statusCode };
        }

        // Saves a line in the admin "Recent activity" list.
        protected void LogAdminAction(string text, string icon, string color)
        {
            db.AdminActivityLogs.Add(new AdminActivityLog
            {
                AdminId = CurrentUserId == 0 ? null : CurrentUserId,
                Text = text,
                Icon = icon,
                Color = color
            });
        }
    }
}

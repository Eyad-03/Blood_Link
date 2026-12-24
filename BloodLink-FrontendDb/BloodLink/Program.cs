using System.Globalization;
using System.Security.Claims;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

// The same dates and numbers on every computer ("14 Dec 2026", "31.95"), even when Windows is in Arabic.
// (The Arabic texts of the site come from language.js.)
CultureInfo.DefaultThreadCurrentCulture = new CultureInfo("en-US", useUserOverride: false);

var builder = WebApplication.CreateBuilder(args);

// MVC: Controllers + Views.
//   - Page controllers (AccountController, DonorController, ...) return the Views.
//   - Data controllers (ChatController, NotificationsController, ...) return JSON to JavaScript.
builder.Services.AddControllersWithViews();

// Database (SQL Server). Connection string: appsettings.json → ConnectionStrings:DefaultConnection
builder.Services.AddDbContext<BloodLinkDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

// ---------- Sign-in with a cookie ----------
// AccountController creates the cookie after a correct login, and the browser sends it with every request.
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.LoginPath = "/Account/Login";              // not signed in → the login page
        options.AccessDeniedPath = "/Account/MyPage";      // a page of another role → the user's own page
        options.ReturnUrlParameter = "returnUrl";
        options.ExpireTimeSpan = TimeSpan.FromDays(7);

        // The addresses that start with /api are called by JavaScript, not opened as pages.
        // They get an error number (401 / 403) instead of a redirect.
        options.Events.OnRedirectToLogin = context => RedirectOrError(context, 401);
        options.Events.OnRedirectToAccessDenied = context => RedirectOrError(context, 403);

        // The account was deleted or suspended after the login → the cookie is not good any more.
        options.Events.OnValidatePrincipal = async context =>
        {
            var db = context.HttpContext.RequestServices.GetRequiredService<BloodLinkDbContext>();
            int.TryParse(context.Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value, out int id);
            if (db.Users.Any(u => u.Id == id && u.Status == AccountStatus.Active)) return;

            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync();
        };
    });
builder.Services.AddAuthorization();

// HttpClient for the data assistant (AssistantController talks to Ollama).
builder.Services.AddHttpClient();

// Sends emails with SMTP (Helpers/EmailSender.cs, settings: appsettings.json → Email).
builder.Services.AddSingleton<EmailSender>();

var app = builder.Build();

// Create / update the database, add the demo accounts, and turn on donors whose 3 months are over.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<BloodLinkDbContext>();
    db.Database.Migrate();
    DbInitializer.Seed(db);
    DonationRules.ReactivateDonors(db);
    AppointmentRecords.AddMissing(db);
}

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseRouting();

app.UseAuthentication();   // reads the sign-in cookie (must come before UseAuthorization)
app.UseAuthorization();    // checks [Authorize] and [Authorize(Roles = "...")]

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}");

app.Run();

static Task RedirectOrError(RedirectContext<CookieAuthenticationOptions> context, int errorCode)
{
    if (context.Request.Path.StartsWithSegments("/api")) context.Response.StatusCode = errorCode;
    else context.Response.Redirect(context.RedirectUri);
    return Task.CompletedTask;
}

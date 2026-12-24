using BloodLink.Data;
using BloodLink.Helpers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// MVC: Controllers + Views.
//   - Page controllers (HomeController, AccountController, ...) return the Views.
//   - Data controllers (RequestsController, ...) return JSON to the JavaScript pages.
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

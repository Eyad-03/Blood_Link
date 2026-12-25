using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "New venue requests": a hall owner asks to add a hall (HallController.List), and the supervisor decides:
    //   approve → a new Hall is created, and hospitals can book it
    //   reject  → the reason is saved with the request
    public class ConferenceVenuesController : ConferenceBaseController
    {
        private readonly IWebHostEnvironment env;
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpFactory;

        public ConferenceVenuesController(BloodLinkDbContext db, IWebHostEnvironment env, IConfiguration config, IHttpClientFactory httpFactory) : base(db)
        {
            this.env = env;
            this.config = config;
            this.httpFactory = httpFactory;
        }

        // GET: /ConferenceVenues?search=amman&open=3&doc=7
        // open = the request in the window,   doc = the document that is open over the window
        public IActionResult Index(string? search, int? open, int? doc, int page = 1)
        {
            var all = db.VenueRequests.Include(v => v.Documents).ToList();
            var rows = all.Where(v => string.IsNullOrWhiteSpace(search) || Matches(v, search.Trim()));

            var selected = all.FirstOrDefault(v => v.Id == open);
            var file = selected?.Documents.FirstOrDefault(d => d.Id == doc);

            return View(new ConferenceVenuesViewModel
            {
                Rows = OnePage(rows.OrderByDescending(v => v.Status == VenueRequestStatus.Pending).ThenByDescending(v => v.CreatedAt).ToList(), page),
                Search = search,
                Selected = selected,
                HallSharePercent = StripeApi.HallSharePercent(config),
                Document = file == null ? null : new DocumentViewModel
                {
                    Title = file.Label,
                    FileName = Path.GetFileName(file.FilePath),
                    From = selected!.OwnerName,
                    Url = "/Documents/Venue/" + file.Id,
                    Exists = System.IO.File.Exists(UploadStorage.FullPath(env, file.FilePath))
                }
            });
        }

        // POST: /ConferenceVenues/Approve/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Approve(int id, string? note)
        {
            var request = db.VenueRequests.Find(id);
            if (request == null) return NotFound();
            if (request.Status != VenueRequestStatus.Pending) return Back(id, "This request was already reviewed.");

            // ---- 1. Create the hall from the request ----
            var hall = new Hall
            {
                Name = request.Name,
                Governorate = request.Governorate,
                EntityType = request.EntityType,
                Location = request.Location,
                Capacity = request.Capacity,
                Price = request.Price,
                Rating = 0,              // no reviews yet (the page shows "New")
                Tag = "New venue",
                ImageUrl = $"/api/venues/photo/{request.Id}",   // DocumentsController.VenuePhoto
                Description = request.Description,
                SupportedEvents = request.SupportedEvents,
                Features = request.Features,
                IsActive = true,
                // where the hall receives its part of every booking
                BankAccountHolder = request.BankAccountHolder,
                BankName = request.BankName,
                Iban = request.Iban,
                SwiftCode = request.SwiftCode
            };
            db.Halls.Add(hall);
            db.SaveChanges();   // now the hall has an Id

            // ---- 2. Close the request ----
            request.HallId = hall.Id;
            request.Status = VenueRequestStatus.Approved;
            request.SupervisorNote = string.IsNullOrWhiteSpace(note) ? "Your venue is now listed on BloodLink and can be booked." : note.Trim();
            request.ReviewedAt = DateTime.UtcNow;
            LogAdminAction($"Conference supervisor added the venue \"{request.Name}\"", "check", "#13895f");
            db.SaveChanges();

            // ---- 3. Give the hall a Stripe account, so its part of every booking is sent to it ----
            // If Stripe says no, the hall is still listed. It is connected later, when the supervisor sends its first share.
            var (accountId, error) = await StripeApi.CreateHallAccount(httpFactory, config, hall,
                request.ContactName, request.Email, HttpContext.Connection.RemoteIpAddress?.ToString());
            hall.StripeAccountId = accountId;
            db.SaveChanges();

            ShowSuccess(accountId != null
                ? $"{hall.Name} is now listed and connected to Stripe."
                : $"{hall.Name} is listed, but it is not connected to Stripe yet ({error}). It will be connected when you send its first share.");
            return GoBack("/ConferenceVenues?open=" + id);
        }

        // POST: /ConferenceVenues/Reject/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Reject(int id, string? note)
        {
            var request = db.VenueRequests.Find(id);
            if (request == null) return NotFound();
            if (request.Status != VenueRequestStatus.Pending) return Back(id, "This request was already reviewed.");
            if (string.IsNullOrWhiteSpace(note)) return Back(id, "Add a short reason for the venue owner.");

            request.Status = VenueRequestStatus.Rejected;
            request.SupervisorNote = note.Trim();
            request.ReviewedAt = DateTime.UtcNow;
            LogAdminAction($"Conference supervisor rejected the venue \"{request.Name}\"", "x", "#d41d3d");
            db.SaveChanges();
            return Back(id, $"VR-{id} rejected.");
        }

        // ---------------- Helpers ----------------

        private IActionResult Back(int id, string message)
        {
            ShowMessage(message);
            return GoBack("/ConferenceVenues?open=" + id);
        }

        private static bool Matches(VenueRequest v, string word)
        {
            string text = $"VR-{v.Id} {v.Name} {v.OwnerName} {v.Governorate} {v.ContactName}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

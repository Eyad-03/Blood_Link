using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // "List your venue": a hall owner asks to add a hall to the site. Signing in is not needed.
    // The conference supervisor approves or rejects the request (ConferenceVenuesController).
    public class HallController : BaseController
    {
        private readonly IWebHostEnvironment env;
        private readonly IConfiguration config;

        public HallController(BloodLinkDbContext db, IWebHostEnvironment env, IConfiguration config) : base(db)
        {
            this.env = env;
            this.config = config;
        }

        // GET: /Hall/List
        [HttpGet]
        public IActionResult List()
        {
            // Signed in? Fill the name and the email. The user can change them.
            var me = CurrentUser();
            return ShowForm(new ListVenueViewModel { ContactName = me?.FullName ?? "", Email = me?.Email ?? "" });
        }

        // POST: /Hall/List
        [HttpPost]
        [ValidateAntiForgeryToken]
        [RequestSizeLimit(100_000_000)]
        public async Task<IActionResult> List(ListVenueViewModel form)
        {
            // ---- 1. Check the form and the files before saving anything ----
            if (form.Events.Count == 0) ModelState.AddModelError("Events", "Choose at least one event type the venue supports.");
            CheckFile("Photo", form.Photo, UploadStorage.PhotoTypes);
            CheckFile("Ownership", form.Ownership, UploadStorage.AllowedTypes);
            CheckFile("Registration", form.Registration, UploadStorage.AllowedTypes);
            CheckFile("Safety", form.Safety, UploadStorage.AllowedTypes);
            CheckFile("FloorPlan", form.FloorPlan, UploadStorage.AllowedTypes);
            if (!ModelState.IsValid) return ShowForm(form);

            // ---- 2. Save the request (so it gets an Id) ----
            var request = new VenueRequest
            {
                RequestedById = CurrentUserId == 0 ? null : CurrentUserId,   // null = sent by a guest
                Name = form.Name.Trim(),
                OwnerName = form.OwnerName.Trim(),
                EntityType = form.EntityType,
                Governorate = form.Governorate,
                Location = form.Location.Trim(),
                Capacity = form.Capacity!.Value,
                Price = form.Price!.Value,
                SupportedEvents = string.Join(",", form.Events.Intersect(ListVenueViewModel.AllEvents)),
                Features = string.Join(",", form.Features.Intersect(ListVenueViewModel.AllFeatures)),
                Description = form.Description.Trim(),
                ContactName = form.ContactName.Trim(),
                ContactRole = form.ContactRole?.Trim(),
                Email = form.Email.Trim(),
                Phone = form.Phone.Trim(),
                BankAccountHolder = form.BankAccountHolder.Trim(),
                BankName = form.BankName,
                Iban = form.Iban.Replace(" ", "").ToUpper(),
                SwiftCode = form.SwiftCode?.ToUpper(),
                PhotoPath = "uploading"
            };
            db.VenueRequests.Add(request);
            db.SaveChanges();

            // ---- 3. Save the files ----
            request.PhotoPath = Path.Combine($"venue-{request.Id}", "cover" + Path.GetExtension(form.Photo!.FileName).ToLower());
            await UploadStorage.Save(env, form.Photo, request.PhotoPath);
            await SaveDocument(request, "Proof of ownership or lease contract", form.Ownership);
            await SaveDocument(request, "Entity registration certificate", form.Registration);
            await SaveDocument(request, "Civil defense safety certificate", form.Safety);
            await SaveDocument(request, "Floor plan or extra photos", form.FloorPlan);
            db.SaveChanges();

            // ---- 4. Show "Your request was sent" ----
            TempData["VenueSent"] = $"Request VR-{request.Id} for “{request.Name}” was sent to the conference supervisor. "
                + $"They will review the details and documents and contact you at {request.Email}.";
            return RedirectToAction("List");
        }

        // The old addresses of the halls. Booking a hall is now inside the hospital dashboard.
        // GET: /Hall
        public IActionResult Index()
        {
            return Redirect("/HallBookings/Halls");
        }

        // GET: /Hall/Requests
        public IActionResult Requests()
        {
            return Redirect("/HallBookings");
        }

        // ---------------- Helpers ----------------

        private IActionResult ShowForm(ListVenueViewModel form)
        {
            ViewBag.HallSharePercent = StripeApi.HallSharePercent(config);   // appsettings.json → Stripe (70)
            return View("List", form);
        }

        private void CheckFile(string field, IFormFile? file, Dictionary<string, string> allowedTypes)
        {
            if (file == null) return;   // [Required] already added an error
            string? problem = UploadStorage.Problem(file, allowedTypes);
            if (problem != null) ModelState.AddModelError(field, problem);
        }

        // App_Data/uploads/venue-3/9/contract.pdf   =   venue-<request id>/<document id>/<the original file name>
        private async Task SaveDocument(VenueRequest request, string label, IFormFile? file)
        {
            if (file == null) return;
            var doc = new VenueRequestDocument { VenueRequestId = request.Id, Label = label, FilePath = "uploading" };
            db.VenueRequestDocuments.Add(doc);
            db.SaveChanges();   // now the document has an Id

            doc.FilePath = Path.Combine($"venue-{request.Id}", doc.Id.ToString(), UploadStorage.SafeFileName(file.FileName));
            await UploadStorage.Save(env, file, doc.FilePath);
        }
    }
}

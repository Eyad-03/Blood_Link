using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Hall bookings": the hospital books a hall for a campaign.
    //   1. Halls  → choose a hall        2. Book → send the form and 3 documents
    //   3. the conference supervisor approves the request (ConferencePanelController)
    //   4. Index  → pay for it (stripe-pay.js + PaymentsController.PayHallBooking)
    public class HallBookingsController : HospitalBaseController
    {
        private readonly IWebHostEnvironment env;
        private readonly IConfiguration config;

        public HallBookingsController(BloodLinkDbContext db, IWebHostEnvironment env, IConfiguration config) : base(db)
        {
            this.env = env;
            this.config = config;
        }

        // ===================== My bookings =====================

        // GET: /HallBookings?status=Approved&sort=newest&search=zaha&open=5&pay=5
        // open = the booking in the details window, pay = the booking in the payment window
        public IActionResult Index(string status = "All", string sort = "newest", string? search = null, int? open = null, int? pay = null)
        {
            var all = db.HallBookings
                .Include(b => b.Hall).Include(b => b.Documents)
                .Where(b => b.RequestedById == CurrentUserId)
                .OrderByDescending(b => b.CreatedAt)
                .ToList();

            var rows = all;
            if (status != "All") rows = rows.Where(b => HallBookingsViewModel.GroupOf(b) == status).ToList();
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(b => Matches(b, search.Trim())).ToList();

            if (sort == "oldest") rows = rows.OrderBy(b => b.CreatedAt).ToList();
            else if (sort == "eventDate") rows = rows.OrderBy(b => b.EventDate).ToList();
            else rows = rows.OrderBy(b => b.Status == HallBookingStatus.Approved ? 0 : 1).ToList();   // the ones to pay stay on top

            return View(new HallBookingsViewModel
            {
                All = all,
                Rows = rows,
                Status = status,
                Sort = sort,
                Search = search,
                Details = all.FirstOrDefault(b => b.Id == open),
                Pay = all.FirstOrDefault(b => b.Id == pay && b.Status == HallBookingStatus.Approved),
                HallSharePercent = StripeApi.HallSharePercent(config)
            });
        }

        private static bool Matches(HallBooking b, string word)
        {
            string text = $"{b.Id} {b.Hall.Name} {b.OrganizationName} {b.EventType} {b.Hall.Governorate}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }

        // ===================== Choose a hall =====================

        // GET: /HallBookings/Halls?governorate=Amman&eventType=Workshop&capacity=100&sort=priceLow&search=zaha&open=3
        public IActionResult Halls(HallsViewModel filters, int? open)
        {
            FillHalls(filters);
            filters.Details = filters.Rows.FirstOrDefault(h => h.Id == open);
            return View(filters);
        }

        // ===================== Send a booking request =====================

        // GET: /HallBookings/Book/3   (3 = the hall)
        [HttpGet]
        public IActionResult Book(int id)
        {
            var hall = db.Halls.FirstOrDefault(h => h.Id == id && h.IsActive);
            if (hall == null) return NotFound();

            // Fill what we already know. The user can change it.
            var me = CurrentUser()!;
            return ShowForm(hall, new BookHallViewModel
            {
                Organization = db.Organizations.Find(MyOrgId)!.Name,
                ContactName = me.FullName,
                Email = me.Email
            });
        }

        // POST: /HallBookings/Book/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        [RequestSizeLimit(100_000_000)]
        public async Task<IActionResult> Book(int id, BookHallViewModel booking)
        {
            var hall = db.Halls.FirstOrDefault(h => h.Id == id && h.IsActive);
            if (hall == null) return NotFound();

            // ---- 1. Check the form and the files before saving anything ----
            if (booking.EventDate <= Today) ModelState.AddModelError("Booking.EventDate", "Please choose an event date from tomorrow onwards.");
            if (booking.Attendees > hall.Capacity) ModelState.AddModelError("Booking.Attendees", $"This hall has room for {hall.Capacity} people.");
            CheckFile("Booking.Letter", booking.Letter, UploadStorage.AllowedTypes);
            CheckFile("Booking.Plan", booking.Plan, UploadStorage.HallBookingTypes);   // the plan can also be a Word file
            CheckFile("Booking.Registration", booking.Registration, UploadStorage.AllowedTypes);
            if (!ModelState.IsValid) return ShowForm(hall, booking);

            // ---- 2. Save the booking (so it gets an Id) ----
            var row = new HallBooking
            {
                HallId = hall.Id,
                RequestedById = CurrentUserId,
                OrganizationName = booking.Organization.Trim(),
                ContactName = booking.ContactName.Trim(),
                Email = booking.Email.Trim(),
                Phone = booking.Phone.Trim(),
                EventType = booking.EventType,
                EventDate = booking.EventDate!.Value,
                EventTime = booking.EventTime,
                Attendees = booking.Attendees!.Value,
                Description = booking.Description.Trim(),
                Price = hall.Price,
                Status = HallBookingStatus.PendingApproval
            };
            db.HallBookings.Add(row);
            db.SaveChanges();

            // ---- 3. Save the files ----
            await SaveFile(row, "Official venue booking request letter", booking.Letter!);
            await SaveFile(row, "Event plan", booking.Plan!);
            await SaveFile(row, "Proof of organization registration", booking.Registration!);

            ShowSuccess($"Request sent for {hall.Name}. You can pay here once it is approved.");
            return RedirectToAction("Index");
        }

        // ---------------- Helpers ----------------

        // The page of the halls, with the booking form open over it.
        private IActionResult ShowForm(Hall hall, BookHallViewModel form)
        {
            var model = new HallsViewModel { BookHall = hall, Booking = form };
            FillHalls(model);
            return View("Halls", model);
        }

        private void FillHalls(HallsViewModel m)
        {
            var halls = db.Halls.Where(h => h.IsActive).OrderBy(h => h.Id).ToList();
            if (!string.IsNullOrWhiteSpace(m.Search))
                halls = halls.Where(h => $"{h.Name} {h.Location} {h.Governorate} {h.EntityType}".Contains(m.Search.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            if (!string.IsNullOrEmpty(m.Governorate)) halls = halls.Where(h => h.Governorate == m.Governorate).ToList();
            if (!string.IsNullOrEmpty(m.EventType)) halls = halls.Where(h => HallsViewModel.Words(h.SupportedEvents).Contains(m.EventType)).ToList();
            if (m.Capacity != null) halls = halls.Where(h => h.Capacity >= m.Capacity).ToList();
            if (m.Sort == "priceLow") halls = halls.OrderBy(h => h.Price).ToList();
            if (m.Sort == "capacity") halls = halls.OrderByDescending(h => h.Capacity).ToList();
            m.Rows = halls;
        }

        private void CheckFile(string field, IFormFile? file, Dictionary<string, string> allowedTypes)
        {
            if (file == null) return;   // [Required] already added an error
            if (file.Length == 0) ModelState.AddModelError(field, "The file is empty.");
            else if (file.Length > UploadStorage.MaxBytes) ModelState.AddModelError(field, "The file is larger than 10 MB.");
            else if (!allowedTypes.ContainsKey(Path.GetExtension(file.FileName).ToLower()))
                ModelState.AddModelError(field, "This type of file is not allowed.");
        }

        // App_Data/uploads/hall-7/12/letter.pdf   =   hall-<booking id>/<document id>/<the original file name>
        private async Task SaveFile(HallBooking booking, string label, IFormFile file)
        {
            var doc = new HallBookingDocument { HallBookingId = booking.Id, Label = label, FilePath = "uploading" };
            db.HallBookingDocuments.Add(doc);
            db.SaveChanges();   // now the document has an Id

            string relativePath = Path.Combine($"hall-{booking.Id}", doc.Id.ToString(), UploadStorage.SafeFileName(file.FileName));
            string fullPath = UploadStorage.FullPath(env, relativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
            using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }
            doc.FilePath = relativePath;
            db.SaveChanges();
        }
    }
}

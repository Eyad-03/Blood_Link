using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.Forms;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // Halls that can be booked for campaigns and conferences.
    //   GET  /api/halls                       list of halls (anyone)
    //   POST /api/halls/bookings              send a booking request (with the 3 documents)
    //   GET  /api/halls/bookings/mine         my booking requests
    //   GET  /api/halls/documents/{docId}     open one uploaded document
    //
    // APPROVAL: the conference supervisor approves / rejects bookings (ConferencePanelController.cs).
    // PAYMENT: after the supervisor approves a booking, the user pays it.
    // The payment step is POST /api/payments/hall-booking/{id} (PaymentsController.cs).
    // When the payment succeeds it sets: booking.Status = HallBookingStatus.Paid; booking.PaidAt = DateTime.UtcNow;
    public class HallsController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public HallsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // (The Hall pages themselves are returned by HallController, without "s".)
        [HttpGet("/api/halls")]
        public IActionResult All()
        {
            var halls = db.Halls.Where(h => h.IsActive).OrderBy(h => h.Id).ToList();
            return Json(halls.Select(h => new
            {
                id = h.Id,
                name = h.Name,
                governorate = h.Governorate,
                entity = h.EntityType ?? "",
                events = (h.SupportedEvents ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries),
                capacity = h.Capacity,
                price = h.Price,
                rating = h.Rating,
                tag = h.Tag ?? "",
                tagClass = h.Tag == "Popular choice" ? "" : h.Tag == "Affordable" ? "amber" : "green",
                location = h.Location ?? "",
                image = h.ImageUrl ?? "",
                description = h.Description ?? "",
                features = (h.Features ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)
            }));
        }

        [Authorize]
        [HttpPost("/api/halls/bookings")]
        [RequestSizeLimit(3 * UploadStorage.MaxBytes + 1_000_000)]   // 3 files of 10 MB + the form
        public async Task<IActionResult> Book([FromForm] HallBookingForm form)
        {
            // The new page sends a form with files. An old copy of the page script (kept in the browser cache)
            // sends JSON instead, so nothing is read and the hall id is 0 → tell the user to refresh.
            if (!Request.HasFormContentType)
                return Error("This page is out of date. Press Ctrl + Shift + R and try again.");

            var hall = db.Halls.Find(form.HallId);
            if (hall == null) return Error("Hall not found.", 404);

            var eventDate = Format.ParseDate(form.EventDate);
            if (eventDate == null || eventDate <= DateOnly.FromDateTime(DateTime.Now))
                return Error("Please choose an event date from tomorrow onwards.");

            // ---- 1. Check the files before saving anything ----
            if (form.Files.Count == 0 || form.Files.Count != form.Labels.Count)
                return Error("Please attach all required documents.");
            foreach (var file in form.Files)
            {
                if (file.Length == 0) return Error($"The file {file.FileName} is empty.");
                if (file.Length > UploadStorage.MaxBytes) return Error($"The file {file.FileName} is larger than 10 MB.");
                string ext = Path.GetExtension(file.FileName).ToLower();
                if (!UploadStorage.HallBookingTypes.ContainsKey(ext)) return Error($"{file.FileName}: only PDF, JPG, PNG or Word files are allowed.");
            }

            // ---- 2. Save the booking (so it gets an Id) ----
            var booking = new HallBooking
            {
                HallId = hall.Id,
                RequestedById = CurrentUserId,
                OrganizationName = form.Organization,
                ContactName = form.ContactName,
                Email = form.Email,
                Phone = form.Phone,
                EventType = form.EventType,
                EventDate = eventDate.Value,
                EventTime = form.EventTime,
                Attendees = form.Attendees,
                Description = form.Description,
                Price = hall.Price,
                Status = HallBookingStatus.PendingApproval
            };
            for (int i = 0; i < form.Files.Count; i++)
                booking.Documents.Add(new HallBookingDocument { Label = form.Labels[i], FilePath = "uploading" });
            db.HallBookings.Add(booking);
            db.SaveChanges();

            // ---- 3. Save every file: App_Data/uploads/hall-7/12/letter.pdf ----
            //      (hall-<booking id>/<document id>/<the original file name>)
            var docs = booking.Documents.ToList();
            for (int i = 0; i < form.Files.Count; i++)
            {
                var file = form.Files[i];
                string relativePath = Path.Combine($"hall-{booking.Id}", docs[i].Id.ToString(), SafeFileName(file.FileName));
                string fullPath = UploadStorage.FullPath(env, relativePath);
                Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
                using (var stream = new FileStream(fullPath, FileMode.Create))
                {
                    await file.CopyToAsync(stream);
                }
                docs[i].FilePath = relativePath;
            }
            db.SaveChanges();

            booking.Hall = hall;
            return Json(ToJson(booking));
        }

        // Opens an uploaded booking document.
        // Allowed: the person who sent the request, the conference supervisor and the admin.
        [Authorize]
        [HttpGet("/api/halls/documents/{docId}")]
        public IActionResult Document(int docId)
        {
            var doc = db.HallBookingDocuments.Include(d => d.HallBooking).FirstOrDefault(d => d.Id == docId);
            if (doc == null) return Error("The file was not found.", 404);

            bool allowed = User.IsInRole("Admin") || User.IsInRole("ConferenceSupervisor") || doc.HallBooking.RequestedById == CurrentUserId;
            if (!allowed) return Error("You don't have access to this file.", 403);

            // Requests sent before file upload was added only have the file name.
            if (!IsUploaded(doc)) return Error("This document was not uploaded (only its name was saved).", 404);
            string fullPath = UploadStorage.FullPath(env, doc.FilePath);
            if (!System.IO.File.Exists(fullPath)) return Error("The file is missing on the server.", 404);

            string ext = Path.GetExtension(fullPath).ToLower();
            string contentType = UploadStorage.HallBookingTypes.GetValueOrDefault(ext, "application/octet-stream");
            return PhysicalFile(fullPath, contentType);
        }

        // A real uploaded file has a path like "hall-7/12/letter.pdf".
        public static bool IsUploaded(HallBookingDocument doc)
        {
            return doc.FilePath.StartsWith("hall-");
        }

        // "../my letter?.pdf" → "my letter_.pdf"  (no folders, no strange characters)
        private static string SafeFileName(string name)
        {
            name = Path.GetFileName(name);
            foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            return name.Length > 100 ? name.Substring(name.Length - 100) : name;
        }

        [Authorize]
        [HttpGet("/api/halls/bookings/mine")]
        public IActionResult Mine()
        {
            var list = db.HallBookings
                .Include(b => b.Hall).Include(b => b.Documents)
                .Where(b => b.RequestedById == CurrentUserId)
                .OrderByDescending(b => b.CreatedAt)
                .ToList();
            return Json(list.Select(ToJson));
        }

        // "PendingApproval" -> "Pending approval" (the text used by the pages)
        public static string StatusText(HallBookingStatus status)
        {
            return status == HallBookingStatus.PendingApproval ? "Pending approval" : status.ToString();
        }

        // JSON shape used by hall-bookings.js, hospital-halls.js, conference.js and admin.js.
        // (Hall and Documents must be loaded with .Include.)
        public static object ToJson(HallBooking b)
        {
            bool paid = b.Status == HallBookingStatus.Paid || b.Status == HallBookingStatus.Completed;
            return new
            {
                id = b.Id.ToString(),
                hallId = b.HallId,
                hallName = b.Hall.Name,
                governorate = b.Hall.Governorate,
                price = b.Price,
                organization = b.OrganizationName,
                contactName = b.ContactName,
                email = b.Email,
                phone = b.Phone,
                eventType = b.EventType,
                eventDate = Format.Date(b.EventDate),
                eventTime = b.EventTime ?? "",
                attendees = b.Attendees,
                description = b.Description ?? "",
                // uploaded = false for old requests that only saved the file name
                documents = b.Documents.Select(d => new { id = d.Id, label = d.Label, fileName = Path.GetFileName(d.FilePath), uploaded = IsUploaded(d) }),
                status = StatusText(b.Status),
                adminNote = b.AdminNote ?? "",
                paymentMethod = b.PaymentMethod ?? "",
                payMethod = b.PaymentMethod ?? "",
                paidAt = Format.Iso(b.PaidAt),
                amountPaid = paid ? b.Price : 0,
                receipt = "HB-" + b.Id,
                // the split of the payment: 70% to the hall, 30% to BloodLink (0 before it is paid)
                hallShare = b.HallShare,
                platformFee = b.PlatformFee,
                hallPaid = !string.IsNullOrEmpty(b.StripeTransferId),   // was the 70% sent to the hall?
                hallStripeConnected = !string.IsNullOrEmpty(b.Hall.StripeAccountId),
                createdAt = Format.Iso(b.CreatedAt)
            };
        }
    }
}

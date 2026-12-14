using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.Forms;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;

namespace BloodLink.Controllers
{
    // "List your venue": a hall owner asks to add their hall to the site.
    //   POST /api/venues/requests              send the request (form + photo + documents) — no sign-in needed
    //   GET  /api/venues/requests/mine         my requests and their status
    //   GET  /api/venues/documents/{docId}     open one uploaded document
    //   GET  /api/venues/photo/{requestId}     the cover photo of the hall
    //
    // The conference supervisor approves / rejects them (ConferencePanelController.cs).
    // When a request is approved, a new Hall is created and people can book it.
    public class VenueRequestsController : BaseController
    {
        private readonly IWebHostEnvironment env;

        // The photo must be an image (it is shown on the Hall page).
        private static readonly Dictionary<string, string> PhotoTypes = new()
        {
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png",
            [".webp"] = "image/webp"
        };

        public VenueRequestsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // Anyone can send it — signing in is NOT required.
        // (A guest cannot follow it in "My Requests"; the supervisor contacts them by email / phone.)
        [HttpPost("/api/venues/requests")]
        [RequestSizeLimit(5 * UploadStorage.MaxBytes + 1_000_000)]   // photo + 4 files of 10 MB + the form
        public async Task<IActionResult> Create([FromForm] VenueRequestForm form)
        {
            if (!Request.HasFormContentType)
                return Error("This page is out of date. Press Ctrl + Shift + R and try again.");

            // ---- 1. Check the data ----
            if (string.IsNullOrWhiteSpace(form.Name) || string.IsNullOrWhiteSpace(form.OwnerName))
                return Error("Please enter the venue name and the entity that owns it.");
            if (string.IsNullOrWhiteSpace(form.Governorate) || string.IsNullOrWhiteSpace(form.Location))
                return Error("Please enter the governorate and the address of the venue.");
            if (form.Capacity < 10 || form.Capacity > 10000) return Error("Capacity must be between 10 and 10,000 people.");
            if (form.Price < 0 || form.Price > 100000) return Error("Please enter a valid price.");
            if (form.Events.Count == 0) return Error("Choose at least one event type the venue supports.");
            if (string.IsNullOrWhiteSpace(form.ContactName) || string.IsNullOrWhiteSpace(form.Email) || string.IsNullOrWhiteSpace(form.Phone))
                return Error("Please enter the contact person, email and phone.");

            // Bank details: the hall's 70% of every booking is paid to this account
            string iban = (form.Iban ?? "").Replace(" ", "").ToUpper();
            string swift = (form.SwiftCode ?? "").Replace(" ", "").ToUpper();
            if (string.IsNullOrWhiteSpace(form.BankAccountHolder) || string.IsNullOrWhiteSpace(form.BankName))
                return Error("Please enter the bank name and the account holder name.");
            if (!IsValidJordanIban(iban))
                return Error("The IBAN is not valid. A Jordanian IBAN has 30 characters and starts with JO, e.g. JO94 CBJO 0010 0000 0000 0131 0003 02.");
            if (swift != "" && !Regex.IsMatch(swift, "^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$"))
                return Error("The SWIFT / BIC code is not valid (8 or 11 letters and numbers).");

            // ---- 2. Check the files before saving anything ----
            if (form.Photo == null || form.Photo.Length == 0) return Error("Please add a photo of the venue.");
            if (form.Photo.Length > UploadStorage.MaxBytes) return Error("The photo is larger than 10 MB.");
            string photoExt = Path.GetExtension(form.Photo.FileName).ToLower();
            if (!PhotoTypes.ContainsKey(photoExt)) return Error("The venue photo must be a JPG, PNG or WEBP image.");

            if (form.Files.Count < 2 || form.Files.Count != form.Labels.Count)
                return Error("Please attach the required documents.");
            foreach (var file in form.Files)
            {
                if (file.Length == 0) return Error($"The file {file.FileName} is empty.");
                if (file.Length > UploadStorage.MaxBytes) return Error($"The file {file.FileName} is larger than 10 MB.");
                string ext = Path.GetExtension(file.FileName).ToLower();
                if (!UploadStorage.AllowedTypes.ContainsKey(ext)) return Error($"{file.FileName}: only PDF, JPG or PNG files are allowed.");
            }

            // ---- 3. Save the request (so it gets an Id) ----
            var request = new VenueRequest
            {
                RequestedById = CurrentUserId == 0 ? null : CurrentUserId,   // null = sent by a guest
                Name = form.Name.Trim(),
                OwnerName = form.OwnerName.Trim(),
                EntityType = form.EntityType,
                Governorate = form.Governorate,
                Location = form.Location.Trim(),
                Capacity = form.Capacity,
                Price = form.Price,
                SupportedEvents = string.Join(",", form.Events),
                Features = string.Join(",", form.Features),
                Description = form.Description,
                ContactName = form.ContactName.Trim(),
                ContactRole = form.ContactRole,
                Email = form.Email.Trim(),
                Phone = form.Phone.Trim(),
                BankAccountHolder = form.BankAccountHolder.Trim(),
                BankName = form.BankName.Trim(),
                Iban = iban,
                SwiftCode = swift == "" ? null : swift,
                PhotoPath = "uploading"
            };
            for (int i = 0; i < form.Files.Count; i++)
                request.Documents.Add(new VenueRequestDocument { Label = form.Labels[i], FilePath = "uploading" });
            db.VenueRequests.Add(request);
            db.SaveChanges();

            // ---- 4. Save the files: App_Data/uploads/venue-3/cover.jpg and venue-3/<doc id>/<file name> ----
            request.PhotoPath = Path.Combine($"venue-{request.Id}", "cover" + photoExt);
            await SaveFile(form.Photo, request.PhotoPath);

            var docs = request.Documents.ToList();
            for (int i = 0; i < form.Files.Count; i++)
            {
                string relativePath = Path.Combine($"venue-{request.Id}", docs[i].Id.ToString(), SafeFileName(form.Files[i].FileName));
                await SaveFile(form.Files[i], relativePath);
                docs[i].FilePath = relativePath;
            }
            db.SaveChanges();

            return Json(ToJson(request));
        }

        [Authorize]
        [HttpGet("/api/venues/requests/mine")]
        public IActionResult Mine()
        {
            var list = db.VenueRequests.Include(v => v.Documents)
                .Where(v => v.RequestedById == CurrentUserId)
                .OrderByDescending(v => v.CreatedAt)
                .ToList();
            return Json(list.Select(ToJson));
        }

        // Allowed: the owner of the request, the conference supervisor and the admin.
        [Authorize]
        [HttpGet("/api/venues/documents/{docId}")]
        public IActionResult Document(int docId)
        {
            var doc = db.VenueRequestDocuments.Include(d => d.VenueRequest).FirstOrDefault(d => d.Id == docId);
            if (doc == null) return Error("The file was not found.", 404);
            if (!CanSee(doc.VenueRequest)) return Error("You don't have access to this file.", 403);

            string fullPath = UploadStorage.FullPath(env, doc.FilePath);
            if (!System.IO.File.Exists(fullPath)) return Error("The file is missing on the server.", 404);
            string ext = Path.GetExtension(fullPath).ToLower();
            return PhysicalFile(fullPath, UploadStorage.AllowedTypes.GetValueOrDefault(ext, "application/octet-stream"));
        }

        // The cover photo. Anyone can see it once the venue is approved (it is used on the Hall page as <img src>).
        // Before approval only the owner, the supervisor and the admin can see it.
        [HttpGet("/api/venues/photo/{requestId}")]
        public IActionResult Photo(int requestId)
        {
            var request = db.VenueRequests.Find(requestId);
            if (request == null) return Error("The photo was not found.", 404);
            if (request.Status != VenueRequestStatus.Approved && !CanSee(request)) return Error("You don't have access to this photo.", 403);

            string fullPath = UploadStorage.FullPath(env, request.PhotoPath);
            if (!System.IO.File.Exists(fullPath)) return Error("The photo is missing on the server.", 404);
            string ext = Path.GetExtension(fullPath).ToLower();
            return PhysicalFile(fullPath, PhotoTypes.GetValueOrDefault(ext, "image/jpeg"));
        }

        private bool CanSee(VenueRequest request)
        {
            return User.IsInRole("Admin") || User.IsInRole("ConferenceSupervisor")
                || (CurrentUserId != 0 && request.RequestedById == CurrentUserId);
        }

        private async Task SaveFile(IFormFile file, string relativePath)
        {
            string fullPath = UploadStorage.FullPath(env, relativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
            using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }
        }

        // A Jordanian IBAN: "JO" + 2 check digits + 4 letters (bank) + 22 letters/numbers = 30 characters.
        // The 2 check digits are tested the official way ("mod 97"), so a mistyped number is caught.
        public static bool IsValidJordanIban(string iban)
        {
            if (!Regex.IsMatch(iban, "^JO[0-9]{2}[A-Z]{4}[0-9A-Z]{22}$")) return false;

            // Move the first 4 characters to the end, turn letters into numbers (A=10 ... Z=35),
            // and the whole number divided by 97 must leave 1.
            string moved = iban.Substring(4) + iban.Substring(0, 4);
            int rest = 0;
            foreach (char c in moved)
            {
                string digits = char.IsLetter(c) ? (c - 'A' + 10).ToString() : c.ToString();
                foreach (char d in digits) rest = (rest * 10 + (d - '0')) % 97;
            }
            return rest == 1;
        }

        // "../my letter?.pdf" → "my letter_.pdf"  (no folders, no strange characters)
        private static string SafeFileName(string name)
        {
            name = Path.GetFileName(name);
            foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            return name.Length > 100 ? name.Substring(name.Length - 100) : name;
        }

        // JSON shape used by conference.js.
        // (Documents must be loaded with .Include.)
        public static object ToJson(VenueRequest v)
        {
            return new
            {
                id = "VR-" + v.Id,
                number = v.Id,
                name = v.Name,
                ownerName = v.OwnerName,
                entityType = v.EntityType,
                governorate = v.Governorate,
                location = v.Location,
                capacity = v.Capacity,
                price = v.Price,
                events = (v.SupportedEvents ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries),
                features = (v.Features ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries),
                description = v.Description ?? "",
                contactName = v.ContactName,
                contactRole = v.ContactRole ?? "",
                email = v.Email,
                phone = v.Phone,
                bankAccountHolder = v.BankAccountHolder,
                bankName = v.BankName,
                iban = v.Iban,
                swiftCode = v.SwiftCode ?? "",
                photoUrl = $"/api/venues/photo/{v.Id}",
                documents = v.Documents.Select(d => new { id = d.Id, label = d.Label, fileName = Path.GetFileName(d.FilePath) }),
                status = v.Status.ToString(),            // Pending | Approved | Rejected
                note = v.SupervisorNote ?? "",
                hallId = v.HallId,
                createdAt = Format.Iso(v.CreatedAt),
                reviewedAt = Format.Iso(v.ReviewedAt)
            };
        }
    }
}

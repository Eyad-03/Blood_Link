using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // Sends the uploaded files back to the browser.
    // The files are in App_Data/uploads, which is not public, so every action first checks who is asking.
    public class DocumentsController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public DocumentsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
        }

        // GET: /Documents/Account/5   → a document that a hospital sent for verification
        [Authorize(Roles = "Admin")]
        public IActionResult Account(int id)
        {
            var doc = db.OrganizationDocuments.Find(id);
            if (doc == null) return NotFound();
            return SendFile(doc.FilePath);
        }

        // GET: /Documents/Report/5   → a file that came with a report
        [Authorize(Roles = "Admin")]
        public IActionResult Report(int id)
        {
            var file = db.ReportAttachments.Find(id);
            if (file == null) return NotFound();
            return SendFile(file.FilePath);
        }

        // GET: /Documents/Booking/5   → a document of a hall booking
        [Authorize]
        public IActionResult Booking(int id)
        {
            var doc = db.HallBookingDocuments.Include(d => d.HallBooking).FirstOrDefault(d => d.Id == id);
            if (doc == null || !CanSee(doc.HallBooking.RequestedById)) return NotFound();
            return SendFile(doc.FilePath);
        }

        // GET: /Documents/Venue/5   → a document of a request to add a hall
        [Authorize]
        public IActionResult Venue(int id)
        {
            var doc = db.VenueRequestDocuments.Include(d => d.VenueRequest).FirstOrDefault(d => d.Id == id);
            if (doc == null || !CanSee(doc.VenueRequest.RequestedById)) return NotFound();
            return SendFile(doc.FilePath);
        }

        // GET: /api/venues/photo/3   → the photo of a hall (3 = the request)
        // This address is saved in the database (Hall.ImageUrl), so do not change it.
        // Everybody can see the photo after the hall is approved.
        [HttpGet("/api/venues/photo/{id}")]
        public IActionResult VenuePhoto(int id)
        {
            var request = db.VenueRequests.Find(id);
            if (request == null) return NotFound();
            if (request.Status != VenueRequestStatus.Approved && !CanSee(request.RequestedById)) return NotFound();
            return SendFile(request.PhotoPath);
        }

        // ---------------- Helpers ----------------

        // The admin, the conference supervisor and the person who sent the file.
        private bool CanSee(int? ownerId)
        {
            return User.IsInRole("Admin") || User.IsInRole("ConferenceSupervisor")
                || (CurrentUserId != 0 && ownerId == CurrentUserId);
        }

        private IActionResult SendFile(string path)
        {
            string fullPath = UploadStorage.FullPath(env, path);
            if (!System.IO.File.Exists(fullPath)) return NotFound();

            string type = UploadStorage.ReportTypes.GetValueOrDefault(Path.GetExtension(fullPath).ToLower(), "application/octet-stream");
            return PhysicalFile(fullPath, type);
        }
    }
}

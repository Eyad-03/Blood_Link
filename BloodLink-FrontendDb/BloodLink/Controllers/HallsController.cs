using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The hall bookings for the admin and conference dashboards.
    //   GET  /api/halls/documents/{docId}     open one uploaded document
    //
    // The hospital books and pays in HallBookingsController.cs,
    // the conference supervisor approves / rejects in ConferencePanelController.cs.
    public class HallsController : BaseController
    {
        private readonly IWebHostEnvironment env;

        public HallsController(BloodLinkDbContext db, IWebHostEnvironment env) : base(db)
        {
            this.env = env;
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

        // "PendingApproval" -> "Pending approval" (the text used by the pages)
        public static string StatusText(HallBookingStatus status)
        {
            return status == HallBookingStatus.PendingApproval ? "Pending approval" : status.ToString();
        }

        // JSON shape used by conference.js and admin.js.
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

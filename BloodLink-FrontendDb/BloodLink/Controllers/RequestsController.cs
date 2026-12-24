using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The buttons of a blood request between a patient (recipient) and a donor.
    // The pages that show the requests are in DonorController and RecipientController.
    //
    // Every button is a small form (POST). The action changes the database,
    // saves a message for the user and goes back to the page.
    [Authorize]
    public class RequestsController : BaseController
    {
        public RequestsController(BloodLinkDbContext db) : base(db) { }

        // POST: /Requests/Send   (the "Send a request" window of /Donor/Search)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Recipient")]
        public IActionResult Send(int donorId, int hospitalId, string? bloodType, RequestPriority priority)
        {
            var me = CurrentUser()!;
            var donor = db.Users.FirstOrDefault(u => u.Id == donorId && u.Role == UserRole.Donor);
            var hospital = db.Organizations.FirstOrDefault(o => o.Id == hospitalId && o.Status == OrganizationStatus.Active);
            var type = Format.ParseBlood(bloodType) ?? donor?.BloodType ?? me.BloodType;

            string? problem = null;
            if (donor == null) problem = "Donor not found.";
            else if (!donor.IsAvailable) problem = "This donor is not available right now. Please choose another donor.";
            else if (hospital == null) problem = "Please choose the hospital where the donation will happen.";
            else if (type == null) problem = "Please choose the blood type you need.";

            if (problem != null)
            {
                ShowMessage(problem);
                return GoBack("/Donor/Search");
            }

            db.BloodRequests.Add(new BloodRequest
            {
                RecipientId = me.Id,
                DonorId = donor!.Id,
                HospitalId = hospital!.Id,
                BloodType = type!.Value,
                Priority = priority,
                Units = 1,
                Location = me.City
            });
            db.SaveChanges();

            TempData["RequestSent"] = "yes";   // Search.cshtml shows the hearts
            ShowMessage($"{priority} request sent to {donor.FullName}");
            return GoBack("/Donor/Search");
        }

        // POST: /Requests/Accept/5   (only the donor)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult Accept(int id)
        {
            var request = FindMyRequest(id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Pending)
                ShowMessage("This request was already answered.");
            else if (DonationRules.IsResting(request.Donor))
                ShowMessage($"You donated recently. You can accept requests again from {request.Donor.AvailableAgainOn:d MMM yyyy}.");
            else if (!request.Donor.IsAvailable)
                ShowMessage("Turn on your availability before accepting a request.");
            else
            {
                request.Status = BloodRequestStatus.Accepted;
                request.RespondedAt = DateTime.UtcNow;
                AddSystemMessage(request.Id, "Request accepted by the donor. You can now chat to coordinate the donation safely.");
                db.SaveChanges();
                ShowMessage("Request accepted. Coordinate through the hospital.");
            }
            return GoBack("/Donor/Requests");
        }

        // POST: /Requests/Decline/5   (only the donor)
        [HttpPost]
        [ValidateAntiForgeryToken]
        [Authorize(Roles = "Donor")]
        public IActionResult Decline(int id)
        {
            var request = FindMyRequest(id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Pending)
                ShowMessage("This request was already answered.");
            else
            {
                request.Status = BloodRequestStatus.Declined;
                request.RespondedAt = DateTime.UtcNow;
                db.SaveChanges();
                ShowMessage("Request declined.");
            }
            return GoBack("/Donor/Requests");
        }

        // POST: /Requests/Complete/5   (the donor or the patient, after the donation)
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Complete(int id)
        {
            var request = FindMyRequest(id);
            if (request == null) return NotFound();

            if (request.Status != BloodRequestStatus.Accepted)
            {
                ShowMessage("Only accepted requests can be completed.");
                return GoBack("/");
            }

            request.Status = BloodRequestStatus.Completed;
            request.CompletedAt = DateTime.UtcNow;
            AddSystemMessage(request.Id, "Donation marked as completed. This conversation is now read-only.");

            // Count it as a donation on the donor's profile.
            var today = DateOnly.FromDateTime(DateTime.Now);
            db.DonationRecords.Add(new DonationRecord
            {
                OrganizationId = request.HospitalId,
                DonorId = request.DonorId,
                DonorName = request.Donor.FullName,
                DonorEmail = request.Donor.Email,
                RecipientName = request.Recipient.FullName,
                RecipientEmail = request.Recipient.Email,
                BloodType = request.BloodType,
                Units = request.Units,
                DonationDate = today,
                Status = DonationRecordStatus.Verified,
                BloodRequestId = request.Id,
                Notes = "Blood request #" + request.Id
            });
            DonationRules.MarkDonated(request.Donor, today);   // the donor rests for 3 months now
            db.SaveChanges();

            ShowMessage(User.IsInRole("Donor") ? "Donation marked as completed." : "Request marked as completed.");
            return GoBack("/");
        }

        // ===================== Helpers =====================

        // The request with this id, only if I am its donor or its patient (null = not found or not mine).
        private BloodRequest? FindMyRequest(int id)
        {
            return db.BloodRequests
                .Include(r => r.Donor)
                .Include(r => r.Recipient)
                .FirstOrDefault(r => r.Id == id && (r.DonorId == CurrentUserId || r.RecipientId == CurrentUserId));
        }

        // A grey message in the chat written by BloodLink (not by a person).
        private void AddSystemMessage(int requestId, string text)
        {
            db.ChatMessages.Add(new ChatMessage { BloodRequestId = requestId, SenderType = ChatSender.System, Text = text });
        }
    }
}

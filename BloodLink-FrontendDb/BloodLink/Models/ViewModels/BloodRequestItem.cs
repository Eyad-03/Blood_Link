using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // One blood request in a list (Donor → Requests and Recipient → Requests).
    public class BloodRequestItem
    {
        public BloodRequest Request { get; set; } = null!;

        // Distance between the donor and the patient (null = we don't know it).
        public double? Km { get; set; }

        // Phone and email are shown only after the donor accepts.
        public bool ShowContact => Request.Status == BloodRequestStatus.Accepted || Request.Status == BloodRequestStatus.Completed;
    }
}

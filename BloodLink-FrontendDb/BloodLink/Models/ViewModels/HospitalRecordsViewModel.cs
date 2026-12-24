using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalRecords/Index.cshtml needs.
    public class HospitalRecordsViewModel
    {
        public const int PageSize = 8;   // records per page

        public List<DonationRecord> All { get; set; } = new();    // for the numbers
        public List<DonationRecord> Found { get; set; } = new();  // after the search (for the numbers on the tabs)
        public List<DonationRecord> Rows { get; set; } = new();   // the chosen tab and page
        public string Status { get; set; } = "Verified";          // the tab: Verified, Pending or All
        public string? Search { get; set; }

        public int Page { get; set; } = 1;
        public int TotalPages { get; set; } = 1;
        public int TotalRows { get; set; }                        // in the chosen tab, on all the pages
        public NewRecordViewModel NewRecord { get; set; } = new();
    }

    // The form "Verify a donation transfer".
    public class NewRecordViewModel
    {
        [Required(ErrorMessage = "Please enter the donor's name."), MaxLength(80)]
        public string Donor { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid donor email.")]
        [EmailAddress(ErrorMessage = "Please enter a valid donor email."), MaxLength(256)]
        public string DonorEmail { get; set; } = "";

        public string BloodType { get; set; } = "";   // "A+" (the controller checks it)

        [Required(ErrorMessage = "Please enter the recipient's name."), MaxLength(80)]
        public string Recipient { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid recipient email.")]
        [EmailAddress(ErrorMessage = "Please enter a valid recipient email."), MaxLength(256)]
        public string RecipientEmail { get; set; } = "";

        [Range(1, 20, ErrorMessage = "The number of units must be between 1 and 20.")]
        public int Units { get; set; } = 1;

        [Required(ErrorMessage = "Please choose the donation date.")]
        public DateOnly? Date { get; set; } = DateOnly.FromDateTime(DateTime.Now);

        [MaxLength(300, ErrorMessage = "The note is too long.")]
        public string? Notes { get; set; }
    }
}

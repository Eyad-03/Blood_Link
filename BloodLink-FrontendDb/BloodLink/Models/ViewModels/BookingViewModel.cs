using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The booking form (Views/Donor/Appointments.cshtml).
    // The rules that need the database (rest period, closed days, ...) are in DonorController → CheckBooking.
    public class BookingViewModel
    {
        // Step 1: place
        [Required(ErrorMessage = "Please choose a hospital or donation center.")]
        public int? OrganizationId { get; set; }

        // Step 2: day and time
        [Required(ErrorMessage = "Please choose a day.")]
        public DateOnly? Date { get; set; }

        [Required(ErrorMessage = "Please choose a time.")]
        public TimeOnly? Time { get; set; }

        // Step 3: details
        [Required(ErrorMessage = "Please enter your full name."), MaxLength(80)]
        public string FullName { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid phone number.")]
        [RegularExpression(@"^[+\d][\d\s-]{6,}$", ErrorMessage = "Please enter a valid phone number."), MaxLength(30)]
        public string Phone { get; set; } = "";

        [Required(ErrorMessage = "Please select your blood type.")]
        public string BloodType { get; set; } = "";

        [EmailAddress(ErrorMessage = "Please enter a valid email address."), MaxLength(256)]
        public string? Email { get; set; }

        [Required(ErrorMessage = "Please enter your age.")]
        public int? Age { get; set; }

        [Required(ErrorMessage = "Please enter your weight.")]
        public decimal? Weight { get; set; }

        public DateOnly? LastDonation { get; set; }

        [MaxLength(500)]
        public string? Notes { get; set; }

        // Step 4: health check (null = not answered)
        [Required(ErrorMessage = "Please answer all four questions.")]
        public bool? FeelingWell { get; set; }

        [Required(ErrorMessage = "Please answer all four questions.")]
        public bool? TakesMedication { get; set; }
        [MaxLength(200)]
        public string? MedicationDetail { get; set; }

        [Required(ErrorMessage = "Please answer all four questions.")]
        public bool? TravelledAbroad { get; set; }
        [MaxLength(200)]
        public string? TravelDetail { get; set; }

        [Required(ErrorMessage = "Please answer all four questions.")]
        public bool? RecentProcedure { get; set; }

        // Step 5: review
        public bool Consent { get; set; }

        // ---- Only for showing the page (the user does not fill these) ----
        public List<Organization> Places { get; set; } = new();
        public DateOnly? RestUntil { get; set; }   // the donor can't donate before this day (null = no rest)
        public int StartStep { get; set; }         // the step that is open when the page loads (5 = "Request sent")
    }
}

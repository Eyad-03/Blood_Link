using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.ViewModels
{
    // The donor offer form (Views/Donor/Donate.cshtml).
    public class DonateViewModel
    {
        [Required(ErrorMessage = "Please choose your blood type.")]
        public string BloodType { get; set; } = "";

        [Required(ErrorMessage = "Please enter your full name.")]
        [MinLength(2, ErrorMessage = "Please enter your full name."), MaxLength(80)]
        public string FullName { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid phone number.")]
        [RegularExpression(@"^[+\d][\d\s-]{6,}$", ErrorMessage = "Please enter a valid phone number."), MaxLength(30)]
        public string Phone { get; set; } = "";

        public string ContactMethod { get; set; } = "phone";      // phone | sms | email

        [Required(ErrorMessage = "Please enter your city."), MaxLength(150)]
        public string City { get; set; } = "Irbid";               // "Irbid, University Street"

        public string LocationMode { get; set; } = "approximate"; // approximate | precise
        public double? Latitude { get; set; }                     // only for "precise"
        public double? Longitude { get; set; }

        public bool ShareConsent { get; set; }
        public bool InfoConsent { get; set; }

        // ---- Only for showing the page ----
        public DateOnly? AvailableAgainOn { get; set; }   // not null = the donor is resting after a donation
        public int StartStep { get; set; }                // the step that is open when the page loads (4 = "saved")
    }
}

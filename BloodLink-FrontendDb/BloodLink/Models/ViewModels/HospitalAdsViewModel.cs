using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalAds/Index.cshtml needs.
    public class HospitalAdsViewModel
    {
        public string HospitalName { get; set; } = "";
        public List<Advertisement> All { get; set; } = new();    // for the numbers
        public List<Advertisement> Rows { get; set; } = new();   // after the status filter, only this page
        public string? Status { get; set; }
        public NewAdViewModel NewAd { get; set; } = new();
        public Advertisement? PayAd { get; set; }                // the ad in the payment window
    }

    // The form "Ad details".
    public class NewAdViewModel
    {
        [Required(ErrorMessage = "Please enter the ad title."), MaxLength(70)]
        public string Title { get; set; } = "";

        [Required(ErrorMessage = "Please choose a department."), MaxLength(60)]
        public string Department { get; set; } = "Orthopedics";

        [Required(ErrorMessage = "Please choose the ad type."), MaxLength(60)]
        public string Category { get; set; } = "Free consultation day";

        [MaxLength(14)]
        public string? Badge { get; set; }

        [Required(ErrorMessage = "Please choose the event date.")]
        public DateOnly? EventDate { get; set; } = DateOnly.FromDateTime(DateTime.Now).AddDays(7);

        [Required(ErrorMessage = "Please choose the time.")]
        public TimeOnly? StartTime { get; set; } = new TimeOnly(9, 0);

        [Required(ErrorMessage = "Please choose the time.")]
        public TimeOnly? EndTime { get; set; } = new TimeOnly(14, 0);

        [Required(ErrorMessage = "Please enter the location in the hospital."), MaxLength(60)]
        public string Location { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid contact phone number.")]
        [RegularExpression(@"^[+\d][\d\s-]{6,}$", ErrorMessage = "Please enter a valid contact phone number."), MaxLength(20)]
        public string Phone { get; set; } = "";

        [Required(ErrorMessage = "Please choose the day the ad goes live.")]
        public DateOnly? StartDate { get; set; } = DateOnly.FromDateTime(DateTime.Now);

        [Required(ErrorMessage = "Please write a description of at least 20 characters.")]
        [MinLength(20, ErrorMessage = "Please write a description of at least 20 characters."), MaxLength(300)]
        public string Description { get; set; } = "";

        public bool Booking { get; set; }
        public AdPlan Plan { get; set; } = AdPlan.Featured;
    }
}

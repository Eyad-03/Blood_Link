using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.ViewModels
{
    // The form of Views/Hospital/Profile.cshtml.
    public class HospitalProfileViewModel
    {
        [Required(ErrorMessage = "Hospital name is required."), MaxLength(150)]
        public string Name { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid email address.")]
        [EmailAddress(ErrorMessage = "Please enter a valid email address."), MaxLength(256)]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid phone number.")]
        [RegularExpression(@"^[+\d][\d\s-]{6,}$", ErrorMessage = "Please enter a valid phone number."), MaxLength(30)]
        public string Phone { get; set; } = "";

        [Required(ErrorMessage = "Please enter your city."), MaxLength(60)]
        public string City { get; set; } = "";

        [MaxLength(200)]
        public string? Address { get; set; }
    }
}

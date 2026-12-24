using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.ViewModels
{
    // The fields of the Register page (Views/Account/Register.cshtml).
    public class RegisterViewModel
    {
        public string Role { get; set; } = "donor";         // donor | requester | hospital

        [Required(ErrorMessage = "Please enter your full name.")]
        [MinLength(2, ErrorMessage = "Your name should be at least 2 characters.")]
        public string FullName { get; set; } = "";

        [Required(ErrorMessage = "Please enter your email address.")]
        [EmailAddress(ErrorMessage = "That email doesn’t look quite right.")]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "Please create a password.")]
        [MinLength(8, ErrorMessage = "Use at least 8 characters.")]
        [DataType(DataType.Password)]
        public string Password { get; set; } = "";

        [Required(ErrorMessage = "Please confirm your password.")]
        [Compare("Password", ErrorMessage = "Passwords don’t match yet.")]
        [DataType(DataType.Password)]
        public string ConfirmPassword { get; set; } = "";

        public bool Agree { get; set; }                     // Terms and Privacy Policy

        // Only for "requester" (needs blood)
        public string? RequiredBloodType { get; set; }
        public string? RequestCity { get; set; }

        // Only for "hospital"
        public string? InstitutionName { get; set; }
        public string? InstitutionCity { get; set; }

        // These rules depend on the role, so AccountController checks them (CheckRoleFields).
    }
}

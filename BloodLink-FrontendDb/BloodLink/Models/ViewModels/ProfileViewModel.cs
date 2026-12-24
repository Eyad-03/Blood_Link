using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Mvc.ModelBinding.Validation;

namespace BloodLink.Models.ViewModels
{
    // The profile page (Views/Profile/Index.cshtml).
    public class ProfileViewModel
    {
        // ---- The "Edit profile" form ----
        [Required(ErrorMessage = "Please enter your full name."), MaxLength(80)]
        public string FullName { get; set; } = "";

        [Required(ErrorMessage = "Please enter your email address.")]
        [EmailAddress(ErrorMessage = "That email doesn’t look quite right."), MaxLength(256)]
        public string Email { get; set; } = "";

        [MaxLength(30)]
        public string? Phone { get; set; }

        [MaxLength(60)]
        public string? City { get; set; }

        // ---- Only for showing the page ----
        [ValidateNever]                                          // = don't check it when the form is sent
        public User Me { get; set; } = null!;
        [ValidateNever]
        public Certificate? Certificate { get; set; }
        public List<DateOnly> Donations { get; set; } = new();   // the days I donated, oldest first
        public bool OpenEdit { get; set; }                       // true = open the "Edit profile" window (it has errors)
    }
}

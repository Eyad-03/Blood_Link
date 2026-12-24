using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.ViewModels
{
    // The fields of the Login page (Views/Account/Login.cshtml).
    // The attributes ([Required], ...) are the rules. ASP.NET checks them and puts the result in ModelState.
    public class LoginViewModel
    {
        [Required(ErrorMessage = "Please enter your email address.")]
        [EmailAddress(ErrorMessage = "That email doesn’t look quite right.")]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "Please enter your password.")]
        [DataType(DataType.Password)]
        public string Password { get; set; } = "";

        // true = stay signed in after the browser is closed
        public bool RememberMe { get; set; }

        // The page that asked for the login. We go back to it after signing in.
        public string? ReturnUrl { get; set; }
    }
}

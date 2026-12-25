using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // ===================== The hospital side =====================

    // One doctor in the "Assign a doctor" list.
    public class DoctorChoice
    {
        public int Id { get; set; }
        public string Name { get; set; } = "";
        public int DonorsNow { get; set; }
    }

    // The doctor part of the two hospital windows (Views/Shared/_DoctorStep.cshtml).
    public class DoctorStepViewModel
    {
        public int Id { get; set; }                            // the appointment or the patient's request
        public string FirstStep { get; set; } = "Confirmed";   // the text of step 1
        public bool Completed { get; set; }                    // the hospital already completed the donation
        public BloodDraw? Draw { get; set; }                   // null = no doctor yet
        public List<DoctorChoice> Doctors { get; set; } = new();
        public bool Changing { get; set; }                     // "Change" was pressed: show the list again
        public string ChangeLink { get; set; } = "";
        public string StockText { get; set; } = "";            // "O+ · 1 unit", or why the stock stays the same
    }

    // Everything the page Views/HospitalDoctors/Index.cshtml needs.
    public class HospitalDoctorsViewModel
    {
        public List<DoctorRow> All { get; set; } = new();    // for the numbers
        public List<DoctorRow> Rows { get; set; } = new();   // after the search
        public string? Search { get; set; }
        public DoctorForm? Form { get; set; }                // not null = the "Add / Edit doctor" window is open
    }

    // One row of the doctors table.
    public class DoctorRow
    {
        public User Doctor { get; set; } = null!;
        public int DonorsNow { get; set; }
        public int ThisMonth { get; set; }
        public bool Active => Doctor.Status == AccountStatus.Active;
    }

    // The "Add a doctor" and "Edit doctor" window.
    public class DoctorForm
    {
        public int Id { get; set; }   // 0 = a new doctor

        [Required(ErrorMessage = "Please enter the doctor's name.")]
        [StringLength(80, MinimumLength = 2, ErrorMessage = "The name should be 2 to 80 characters.")]
        public string FullName { get; set; } = "";

        [Required(ErrorMessage = "Please enter an email address.")]
        [EmailAddress(ErrorMessage = "That email doesn’t look quite right.")]
        [MaxLength(256)]
        public string Email { get; set; } = "";

        [MaxLength(30, ErrorMessage = "The phone number is too long.")]
        public string? Phone { get; set; }

        // A new doctor must have a password. For an old one: empty = keep the same password.
        [MinLength(8, ErrorMessage = "Use at least 8 characters.")]
        [DataType(DataType.Password)]
        public string? Password { get; set; }

        [Compare("Password", ErrorMessage = "Passwords don’t match yet.")]
        [DataType(DataType.Password)]
        public string? ConfirmPassword { get; set; }
    }

    // ===================== The doctor side =====================

    // The name and the small number in the sidebar of the doctor (DoctorController fills it).
    public class DoctorSidebar
    {
        public string HospitalName { get; set; } = "";
        public int Donors { get; set; }
    }

    // Everything the page Views/Doctor/Index.cshtml needs.
    public class DoctorHomeViewModel
    {
        public BloodDraw? Current { get; set; }                // the doctor is drawing now
        public List<BloodDraw> Waiting { get; set; } = new();
        public List<BloodDraw> Finished { get; set; } = new(); // today
        public int DrawnToday { get; set; }
        public int DrawnThisMonth { get; set; }

        public BloodDraw? Selected { get; set; }   // the donor in the window
        public string? Answer { get; set; }        // "finish" or "fail": what the window asks for
    }

    // Everything the page Views/Doctor/History.cshtml needs.
    public class DoctorHistoryViewModel
    {
        public const int PageSize = 8;

        public List<BloodDraw> Rows { get; set; } = new();   // only this page
        public int Total { get; set; }
        public int Drawn { get; set; }
        public int Units { get; set; }
        public int Page { get; set; } = 1;
        public int TotalPages { get; set; } = 1;
    }

    // "My account" of the doctor: the name, the phone, and a new password.
    public class DoctorAccountViewModel
    {
        [Required(ErrorMessage = "Please enter your full name.")]
        [StringLength(80, MinimumLength = 2, ErrorMessage = "The name should be 2 to 80 characters.")]
        public string FullName { get; set; } = "";

        [MaxLength(30, ErrorMessage = "The phone number is too long.")]
        public string? Phone { get; set; }

        // Only when the doctor wants a new password.
        [DataType(DataType.Password)]
        public string? CurrentPassword { get; set; }

        [MinLength(8, ErrorMessage = "Use at least 8 characters.")]
        [DataType(DataType.Password)]
        public string? NewPassword { get; set; }

        [Compare("NewPassword", ErrorMessage = "Passwords don’t match yet.")]
        [DataType(DataType.Password)]
        public string? ConfirmPassword { get; set; }
    }
}

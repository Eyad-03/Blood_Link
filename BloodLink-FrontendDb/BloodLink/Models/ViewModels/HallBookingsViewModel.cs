using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HallBookings/Index.cshtml needs (my bookings).
    public class HallBookingsViewModel
    {
        public List<HallBooking> All { get; set; } = new();    // for the numbers
        public List<HallBooking> Rows { get; set; } = new();   // after the filters, only this page
        public string Status { get; set; } = "All";
        public string Sort { get; set; } = "newest";
        public string? Search { get; set; }

        public HallBooking? Details { get; set; }   // the booking in the details window
        public HallBooking? Pay { get; set; }       // the booking in the payment window
        public decimal HallSharePercent { get; set; }

        // The four filters: Pending, Approved, Paid, Rejected.
        public static string GroupOf(HallBooking b)
        {
            if (b.Status == HallBookingStatus.PendingApproval) return "Pending";
            if (b.Status == HallBookingStatus.Completed) return "Paid";   // the event is over, and it was paid
            return b.Status.ToString();
        }
    }

    // The page Views/HallBookings/Halls.cshtml (choose a hall). The first properties are the filters.
    public class HallsViewModel
    {
        public string? Search { get; set; }
        public string? Governorate { get; set; }
        public string? EventType { get; set; }
        public int? Capacity { get; set; }
        public string? Sort { get; set; }

        public List<Hall> Rows { get; set; } = new();
        public Hall? Details { get; set; }                       // the hall in the details window
        public Hall? BookHall { get; set; }                      // the hall in the booking window
        public BookHallViewModel Booking { get; set; } = new();  // the booking form

        // "Conference,Workshop" → ["Conference", "Workshop"]
        public static string[] Words(string? text)
        {
            return (text ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        }
    }

    // The booking form of a hall.
    public class BookHallViewModel
    {
        [Required(ErrorMessage = "Please enter the organization name."), MaxLength(150)]
        public string Organization { get; set; } = "";

        [Required(ErrorMessage = "Please enter the contact person."), MaxLength(100)]
        public string ContactName { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid email address.")]
        [EmailAddress(ErrorMessage = "Please enter a valid email address."), MaxLength(256)]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "Please enter a valid phone number.")]
        [RegularExpression(@"^[+\d][\d\s-]{6,}$", ErrorMessage = "Please enter a valid phone number."), MaxLength(30)]
        public string Phone { get; set; } = "";

        [Required(ErrorMessage = "Please choose the event type."), MaxLength(60)]
        public string EventType { get; set; } = "";

        [Required(ErrorMessage = "Please choose the event date.")]
        public DateOnly? EventDate { get; set; }

        [Required(ErrorMessage = "Please enter the number of attendees.")]
        [Range(1, 100000, ErrorMessage = "Please enter the number of attendees.")]
        public int? Attendees { get; set; }

        [Required(ErrorMessage = "Please choose the time."), MaxLength(40)]
        public string EventTime { get; set; } = "";

        [Required(ErrorMessage = "Please describe the event."), MaxLength(1000)]
        public string Description { get; set; } = "";

        // The three documents
        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Letter { get; set; }

        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Plan { get; set; }

        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Registration { get; set; }
    }
}

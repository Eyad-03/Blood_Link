using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The page "Hall bookings" of the admin (view only) and "Booking requests" of the conference supervisor.
    // Helpers/BookingList.cs fills it.
    public class BookingsViewModel
    {
        public List<HallBooking> All { get; set; } = new();    // for the numbers
        public List<HallBooking> Rows { get; set; } = new();   // after the filters, only this page
        public HallBookingStatus? Status { get; set; }         // null = all
        public string? Search { get; set; }

        public HallBooking? Selected { get; set; }             // the booking in the window
        public DocumentViewModel? Document { get; set; }       // the document that is open over the window
    }

    // How a booking status looks on the pages: the text, the colour and the icon.
    public class BookingStage
    {
        public HallBookingStatus Status { get; set; }
        public string Text { get; set; } = "";
        public string Hint { get; set; } = "";
        public string Color { get; set; } = "";
        public string Icon { get; set; } = "";     // Views/Shared/_Icon.cshtml

        public static readonly List<BookingStage> All = new()
        {
            new() { Status = HallBookingStatus.PendingApproval, Text = "Pending approval", Hint = "Needs review", Color = "#f0a531", Icon = "inbox" },
            new() { Status = HallBookingStatus.Approved, Text = "Approved", Hint = "Awaiting payment", Color = "#13895f", Icon = "check" },
            new() { Status = HallBookingStatus.Paid, Text = "Paid", Hint = "Ready to complete", Color = "#3a72c9", Icon = "pay" },
            new() { Status = HallBookingStatus.Completed, Text = "Completed", Hint = "Done", Color = "#6a4bc4", Icon = "star" },
            new() { Status = HallBookingStatus.Rejected, Text = "Rejected", Hint = "Declined", Color = "#d41d3d", Icon = "x" }
        };

        public static BookingStage Of(HallBookingStatus status)
        {
            return All.First(s => s.Status == status);
        }
    }
}

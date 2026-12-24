using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalAppointments/Index.cshtml needs.
    public class HospitalAppointmentsViewModel
    {
        public List<DonationAppointment> All { get; set; } = new();    // for the numbers
        public List<DonationAppointment> Rows { get; set; } = new();   // after the filters
        public string Status { get; set; } = "All";
        public string? Search { get; set; }

        public DonationAppointment? Selected { get; set; }   // the appointment in the window
        public string? Answer { get; set; }                  // "decline" or "cancel": the window asks for the reason

        // The filter "Closed" shows the declined and the cancelled ones together.
        public static string GroupOf(DonationAppointment a)
        {
            if (a.Status == AppointmentStatus.Declined || a.Status == AppointmentStatus.Cancelled) return "Closed";
            return a.Status.ToString();
        }
    }

    // What the window sends with every button.
    public class AppointmentAnswerForm
    {
        public const int MaxUnits = 2;         // the most units one donor can give in one visit

        public DateOnly? Date { get; set; }
        public TimeOnly? Time { get; set; }
        public string? Note { get; set; }      // message to the donor
        public string? Reason { get; set; }    // only for Decline and Cancel
        public int? Units { get; set; }        // only for Complete: how many units were taken
    }
}

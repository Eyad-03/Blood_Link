using BloodLink.Helpers;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalAppointments/Index.cshtml needs.
    public class HospitalAppointmentsViewModel
    {
        public List<DonationAppointment> All { get; set; } = new();    // for the numbers
        public List<DonationAppointment> Rows { get; set; } = new();   // after the filters, only this page
        public string Status { get; set; } = "All";
        public string? Search { get; set; }

        public DonationAppointment? Selected { get; set; }   // the appointment in the window
        public string? Answer { get; set; }                  // "decline" or "cancel": the window asks for the reason, "doctor": change the doctor

        public Dictionary<int, BloodDraw> Draws { get; set; } = new();   // appointment id → its doctor and result
        public List<DoctorChoice> Doctors { get; set; } = new();         // for "Assign a doctor"

        // null = no doctor yet
        public BloodDraw? DrawOf(DonationAppointment a)
        {
            return Draws.GetValueOrDefault(a.Id);
        }

        // The tab of an appointment. A confirmed one goes to "WithDoctor", then to "Ready".
        // "Closed" shows the declined and the cancelled ones together.
        public string GroupOf(DonationAppointment a)
        {
            if (a.Status == AppointmentStatus.Approved && DrawRules.WithDoctor(DrawOf(a))) return "WithDoctor";
            if (a.Status == AppointmentStatus.Approved && DrawRules.IsDrawn(DrawOf(a))) return "Ready";
            if (a.Status == AppointmentStatus.Declined || a.Status == AppointmentStatus.Cancelled) return "Closed";
            return a.Status.ToString();
        }
    }

    // What the window sends with every button.
    public class AppointmentAnswerForm
    {
        public DateOnly? Date { get; set; }
        public TimeOnly? Time { get; set; }
        public string? Note { get; set; }      // message to the donor
        public string? Reason { get; set; }    // only for Decline and Cancel
    }
}

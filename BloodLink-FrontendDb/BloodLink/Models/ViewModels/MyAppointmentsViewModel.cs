using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/Donor/MyAppointments.cshtml needs.
    public class MyAppointmentsViewModel
    {
        public List<DonationAppointment> All { get; set; } = new();    // all my visits (for the numbers)
        public List<DonationAppointment> List { get; set; } = new();   // the visits of the chosen status
        public DonationAppointment? Selected { get; set; }             // the visit on the right side
        public string Status { get; set; } = "Pending";                // the chosen filter ("All" = every visit)
    }
}

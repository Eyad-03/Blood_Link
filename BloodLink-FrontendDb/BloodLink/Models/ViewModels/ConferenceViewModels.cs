using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The small numbers in the sidebar. ConferenceBaseController fills it,
    // and Views/Shared/_ConferenceLayout.cshtml shows it.
    public class ConferenceSidebar
    {
        public int Bookings { get; set; }    // bookings that wait for the supervisor
        public int Upcoming { get; set; }    // events from today on
        public int Venues { get; set; }      // new halls that wait for a decision
    }

    // Views/Conference/Index.cshtml
    public class ConferenceHomeViewModel
    {
        public List<HallBooking> Bookings { get; set; } = new();
        public List<HallBooking> Waiting { get; set; } = new();    // new and paid bookings, the oldest first
        public List<HallBooking> Upcoming { get; set; } = new();   // the next events
        public int NewVenues { get; set; }
        public MonthsChart Chart { get; set; } = new();
    }

    // Views/ConferenceVenues/Index.cshtml
    public class ConferenceVenuesViewModel
    {
        public List<VenueRequest> Rows { get; set; } = new();
        public string? Search { get; set; }

        public VenueRequest? Selected { get; set; }         // the request in the window
        public DocumentViewModel? Document { get; set; }    // the document that is open over the window
        public decimal HallSharePercent { get; set; }       // the part of every booking that goes to the hall (70)
    }
}

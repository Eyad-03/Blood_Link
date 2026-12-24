using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/Donor/Search.cshtml needs.
    public class DonorSearchViewModel
    {
        // The filters
        public string? Type { get; set; }                  // the patient's blood type
        public string? City { get; set; }
        public bool Compatible { get; set; } = true;       // also show the types that can give to this patient
        public bool Available { get; set; }                // only donors who are available now

        // The results
        public List<DonorItem> Donors { get; set; } = new();
        public List<Organization> Hospitals { get; set; } = new();   // for the "Send a request" window

        // The middle of my city: distances start here when the browser location is off
        public string MyCity { get; set; } = "Irbid";
        public double MyLat { get; set; }
        public double MyLng { get; set; }
    }

    // One donor in the list and on the map.
    public class DonorItem
    {
        public User Donor { get; set; } = null!;
        public double Lat { get; set; }
        public double Lng { get; set; }
        public double Km { get; set; }
        public bool Approximate { get; set; }              // true = the donor did not share the exact point
    }
}

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalDonors/Index.cshtml needs.
    public class HospitalDonorsViewModel
    {
        public int Total { get; set; }                            // all the donors, without the filters
        public int Available { get; set; }                        // after the filters: who can donate now (on all the pages)
        public List<HospitalDonor> Rows { get; set; } = new();    // after the filters, only this page
        public string? Type { get; set; }
        public string? Availability { get; set; }                 // Available | Resting
        public string? Search { get; set; }
    }

    // One donor in the directory (made from the donation records of the hospital).
    public class HospitalDonor
    {
        public string Name { get; set; } = "";
        public string Email { get; set; } = "";
        public string BloodType { get; set; } = "";
        public string Location { get; set; } = "";
        public DateOnly LastDonation { get; set; }
        public int Donations { get; set; }
        public bool Available { get; set; }
        public DateOnly? AvailableAgainOn { get; set; }
    }
}

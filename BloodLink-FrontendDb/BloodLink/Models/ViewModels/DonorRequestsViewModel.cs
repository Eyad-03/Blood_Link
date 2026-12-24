using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/Donor/Requests.cshtml needs.
    public class DonorRequestsViewModel
    {
        public User Donor { get; set; } = null!;

        public List<BloodRequestItem> All { get; set; } = new();       // all my requests (for the numbers)
        public List<BloodRequestItem> Waiting { get; set; } = new();   // requests that wait for my answer
        public List<BloodRequestItem> Rows { get; set; } = new();      // the requests of this page of the list
        public BloodRequestItem? Opened { get; set; }                  // the request in the details panel

        // What the user chose (it is also in the address: ?status=Pending&sort=newest&page=2)
        public string Status { get; set; } = "All";
        public string Sort { get; set; } = "nearest";
        public string? Search { get; set; }
        public int Page { get; set; } = 1;

        public int TotalRows { get; set; }
        public int TotalPages { get; set; }

        public int Count(BloodRequestStatus status) => All.Count(r => r.Request.Status == status);
    }
}

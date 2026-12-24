using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/Recipient/Requests.cshtml needs.
    public class RecipientRequestsViewModel
    {
        public List<BloodRequestItem> All { get; set; } = new();    // all my requests (for the numbers)
        public List<BloodRequestItem> Rows { get; set; } = new();   // the requests of this page of the list
        public BloodRequestItem? Selected { get; set; }             // the request on the right side
        public bool Chosen { get; set; }                            // true = the user pressed a request (phones show only the details)

        // What the user chose (it is also in the address: ?status=Pending&page=2)
        public string Status { get; set; } = "All";
        public string Sort { get; set; } = "newest";
        public string? Search { get; set; }
        public int Page { get; set; } = 1;

        public int TotalRows { get; set; }
        public int TotalPages { get; set; }

        public int Count(BloodRequestStatus status) => All.Count(r => r.Request.Status == status);
    }
}

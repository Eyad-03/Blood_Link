using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalWalkIns/Index.cshtml needs.
    public class HospitalWalkInsViewModel
    {
        public List<BloodRequest> All { get; set; } = new();    // for the numbers
        public List<BloodRequest> Rows { get; set; } = new();   // after the filters
        public string Status { get; set; } = "All";
        public string? Search { get; set; }

        public BloodRequest? Selected { get; set; }   // the request in the window
        public string? Answer { get; set; }           // "missed": the window asks "are you sure?"

        public int Count(BloodRequestStatus status)
        {
            return All.Count(r => r.Status == status);
        }
    }
}

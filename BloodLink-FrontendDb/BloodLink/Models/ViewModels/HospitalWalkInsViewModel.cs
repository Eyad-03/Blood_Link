using BloodLink.Helpers;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalWalkIns/Index.cshtml needs.
    public class HospitalWalkInsViewModel
    {
        public List<BloodRequest> All { get; set; } = new();    // for the numbers
        public List<BloodRequest> Rows { get; set; } = new();   // after the filters, only this page
        public string Status { get; set; } = "All";
        public string? Search { get; set; }

        public BloodRequest? Selected { get; set; }   // the request in the window
        public string? Answer { get; set; }           // "missed": the window asks "are you sure?", "doctor": change the doctor

        public Dictionary<int, BloodDraw> Draws { get; set; } = new();   // request id → its doctor and result
        public List<DoctorChoice> Doctors { get; set; } = new();         // for "Assign a doctor"

        // null = no doctor yet
        public BloodDraw? DrawOf(BloodRequest r)
        {
            return Draws.GetValueOrDefault(r.Id);
        }

        // The tab of a request. A donor on the way goes to "WithDoctor", then to "Ready".
        public string GroupOf(BloodRequest r)
        {
            if (r.Status == BloodRequestStatus.Accepted && DrawRules.WithDoctor(DrawOf(r))) return "WithDoctor";
            if (r.Status == BloodRequestStatus.Accepted && DrawRules.IsDrawn(DrawOf(r))) return "Ready";
            return r.Status.ToString();
        }

        public int Count(string group)
        {
            return All.Count(r => GroupOf(r) == group);
        }
    }
}

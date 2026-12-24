using System.ComponentModel.DataAnnotations;
using BloodLink.Helpers;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // Everything the page Views/HospitalRequests/Index.cshtml needs.
    public class HospitalRequestsViewModel
    {
        public Organization Me { get; set; } = null!;
        public Dictionary<string, int> Stock { get; set; } = new();   // my units:            { "O+": 52, ... }
        public Dictionary<string, int> Spare { get; set; } = new();   // units I can give:    { "O+": 37, ... }

        public List<HospitalRequest> Incoming { get; set; } = new();  // requests of other hospitals
        public List<HospitalRequest> Mine { get; set; } = new();      // my requests
        public List<HospitalRequest> Rows { get; set; } = new();      // the chosen tab and page
        public string Tab { get; set; } = "incoming";                 // incoming | mine
        public int Page { get; set; } = 1;
        public int TotalPages { get; set; } = 1;

        // The windows
        public NewBloodRequestViewModel NewRequest { get; set; } = new();
        public bool ShowForm { get; set; }             // "New blood request" opens again after an error
        public HospitalRequest? Help { get; set; }     // "How many units can you send?"
        public HospitalRequest? Follow { get; set; }   // follow one request
        public int? OpenChat { get; set; }             // the help whose chat is open

        public HospitalHelp? MyHelp(HospitalRequest r)
        {
            return HospitalExchange.MyHelp(r, Me.Id);
        }

        public bool CanHelp(HospitalRequest r)
        {
            return MyHelp(r) == null && HospitalExchange.UnitsLeft(r) > 0 && Spare[Format.Blood(r.BloodType)] > 0;
        }

        // Messages of the other hospital that I did not read.
        public int NewMessages(HospitalHelp h)
        {
            return h.Messages.Count(m => m.OrganizationId != Me.Id && m.ReadAt == null);
        }

        // The red alert: my lowest type that I did not ask for yet (null = nothing is low).
        public string? LowestType()
        {
            var asked = Mine.Where(r => r.Status == HospitalRequestStatus.Open).Select(r => Format.Blood(r.BloodType));
            return Stock.Where(s => s.Value < HospitalExchange.MinimumStock && !asked.Contains(s.Key))
                .OrderBy(s => s.Value).Select(s => s.Key).FirstOrDefault();
        }
    }

    // The form "New blood request".
    public class NewBloodRequestViewModel
    {
        public string Type { get; set; } = "O+";

        [Range(1, 100, ErrorMessage = "The number of units must be between 1 and 100.")]
        public int Units { get; set; } = 10;

        public RequestPriority Priority { get; set; } = RequestPriority.Normal;

        [Required(ErrorMessage = "Please choose the deadline.")]
        public DateTime? NeedBy { get; set; }

        [MaxLength(300, ErrorMessage = "The note is too long.")]
        public string? Note { get; set; }
    }
}

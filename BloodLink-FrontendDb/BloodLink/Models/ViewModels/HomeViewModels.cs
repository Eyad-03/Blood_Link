using System.ComponentModel.DataAnnotations;
using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The home page (Views/Home/Index.cshtml).
    public class HomeViewModel
    {
        public List<Advertisement> Events { get; set; } = new();   // the 3 cards of "What's happening near you"
        public int EventsCount { get; set; }                       // "12 upcoming"
    }

    // The health events page (Views/Home/Ads.cshtml).
    public class EventsViewModel
    {
        public List<Advertisement> Cards { get; set; } = new();    // the turning cards
        public List<Advertisement> Rows { get; set; } = new();     // the list, after the filters
        public int Total { get; set; }                             // before the filters
        public List<string> Departments { get; set; } = new();     // the choices of the filters
        public List<string> Types { get; set; } = new();

        // What the visitor chose
        public string? Search { get; set; }
        public string? Department { get; set; }
        public string? Type { get; set; }
        public string Sort { get; set; } = "soon";                 // soon | new | popular

        public Advertisement? Opened { get; set; }                 // the event in the details window
    }

    // The form "Report an issue" (Views/Home/Report.cshtml).
    public class ReportViewModel
    {
        public const int MaxFiles = 5;

        [Required(ErrorMessage = "Enter your name.")]
        [StringLength(60)]
        public string Name { get; set; } = "";

        [Required(ErrorMessage = "Enter your email so we can reply.")]
        [RegularExpression(@"[^\s@]+@[^\s@]+\.[^\s@]+", ErrorMessage = "Enter a valid email, like name@example.com.")]
        [StringLength(80)]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "Choose who you are.")]
        [StringLength(40)]
        public string Role { get; set; } = "";

        [Required(ErrorMessage = "Pick the closest category.")]
        [StringLength(60)]
        public string Category { get; set; } = "";

        [Required(ErrorMessage = "Say what this report is about.")]
        [StringLength(80)]
        public string Related { get; set; } = "";

        [Required(ErrorMessage = "Add a short title.")]
        [StringLength(90)]
        public string Title { get; set; } = "";

        [Required(ErrorMessage = "Describe what happened in at least 20 characters.")]
        [StringLength(1000, MinimumLength = 20, ErrorMessage = "Describe what happened in at least 20 characters.")]
        public string Body { get; set; } = "";

        public ReportPriority Priority { get; set; } = ReportPriority.Medium;

        public List<IFormFile> Files { get; set; } = new();        // screenshots or documents (optional)

        // The report that was just saved (null = show the form).
        public Report? Sent { get; set; }

        public static readonly string[] Roles = { "Donor", "Hospital", "Organization", "Other" };
    }
}

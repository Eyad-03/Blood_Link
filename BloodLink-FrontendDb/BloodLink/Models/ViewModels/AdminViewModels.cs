using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The small numbers in the sidebar and the bell list. AdminBaseController fills it,
    // and Views/Shared/_AdminLayout.cshtml shows it.
    public class AdminSidebar
    {
        public int Users { get; set; }
        public int Accounts { get; set; }      // organizations that wait for a decision
        public int Bookings { get; set; }      // bookings in progress
        public int Reports { get; set; }       // unread reports
        public List<WaitingItem> Waiting { get; set; } = new();
    }

    // One thing that waits for the admin (Overview and the bell).
    public class WaitingItem
    {
        public string Kind { get; set; } = "";    // the icon: account | booking | report
        public string Title { get; set; } = "";
        public string Text { get; set; } = "";
        public DateTime Time { get; set; }
        public string Href { get; set; } = "";    // the page that opens when it is pressed
    }

    // Views/Admin/Index.cshtml
    public class AdminHomeViewModel
    {
        public List<Organization> Accounts { get; set; } = new();
        public List<HallBooking> Bookings { get; set; } = new();
        public List<Report> Reports { get; set; } = new();
        public List<AdminActivityLog> Activity { get; set; } = new();
        public MonthsChart Chart { get; set; } = new();
    }

    // Views/AdminUsers/Index.cshtml
    public class AdminUsersViewModel
    {
        public List<UserRow> All { get; set; } = new();    // for the numbers
        public List<UserRow> Rows { get; set; } = new();   // after the filters, only this page
        public string Role { get; set; } = "all";
        public string? Search { get; set; }

        // The user in the window
        public User? Selected { get; set; }
        public int Donations { get; set; }
        public List<Report> Reports { get; set; } = new();
    }

    // One row of the users table: a donor, a recipient, or a hospital / center.
    public class UserRow
    {
        public int Id { get; set; }
        public string Name { get; set; } = "";
        public string Email { get; set; } = "";
        public string Phone { get; set; } = "";
        public string City { get; set; } = "";
        public string BloodType { get; set; } = "";
        public string Role { get; set; } = "";       // donor | recipient | hospital | center
        public string RoleText { get; set; } = "";
        public string Status { get; set; } = "";     // Active | Suspended | Pending | Rejected
        public DateTime JoinedAt { get; set; }
        public DateTime? LastActiveAt { get; set; }

        public bool IsOrganization => Role == "hospital" || Role == "center";
    }

    // Views/AdminAccounts/Index.cshtml
    public class AdminAccountsViewModel
    {
        public List<Organization> All { get; set; } = new();
        public List<Organization> Rows { get; set; } = new();
        public string Status { get; set; } = "Pending";      // Pending | Active | Rejected | all
        public string? Search { get; set; }

        public Organization? Selected { get; set; }          // the account in the window
        public DocumentViewModel? Document { get; set; }     // the document that is open over the window
    }

    // Views/AdminReports/Index.cshtml
    public class AdminReportsViewModel
    {
        public List<Report> Rows { get; set; } = new();
        public int Unread { get; set; }
        public int Read { get; set; }
        public string Tab { get; set; } = "unread";          // unread | read
        public string? Search { get; set; }

        public Report? Selected { get; set; }                // the report on the right side
        public DocumentViewModel? Document { get; set; }     // a file of the report
    }
}

namespace BloodLink.Models.ViewModels
{
    // The page numbers under a table (Views/Shared/_Pager.cshtml).
    // BaseController.OnePage(...) fills it.
    public class PagerViewModel
    {
        public string Address { get; set; } = "";   // the page of the site, e.g. "/HospitalAppointments"
        public int Page { get; set; } = 1;          // the open page
        public int TotalPages { get; set; } = 1;
        public int TotalRows { get; set; }          // the rows on all the pages
        public int From { get; set; }               // "Showing 9–16 of 20": 9
        public int To { get; set; }                 //                       16
    }
}

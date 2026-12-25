namespace BloodLink.Models.ViewModels
{
    // The name and the small numbers in the sidebar of the hospital dashboard.
    // HospitalBaseController fills it, and Views/Shared/_HospitalLayout.cshtml shows it.
    public class HospitalSidebar
    {
        public string HospitalName { get; set; } = "";
        public int Records { get; set; }
        public int BloodRequests { get; set; }   // requests that wait for this hospital
        public int Appointments { get; set; }    // donors that wait for an answer, and finished draws to complete
        public int WalkIns { get; set; }         // donors on the way (they accepted a patient's request)
        public int HallsToPay { get; set; }
        public int ActiveAds { get; set; }
    }
}

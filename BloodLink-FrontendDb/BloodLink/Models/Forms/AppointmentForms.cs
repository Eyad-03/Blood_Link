namespace BloodLink.Models.Forms
{
    // Hospital decision on an appointment (/Hospital → Appointments).
    public class AppointmentDecisionForm
    {
        public string Action { get; set; } = "";         // approve | decline | cancel | complete
        public string? Date { get; set; }
        public string? Time { get; set; }
        public string? Note { get; set; }
        public string? Reason { get; set; }
        public bool AddStock { get; set; }
    }
}

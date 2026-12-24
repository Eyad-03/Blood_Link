namespace BloodLink.Models.Forms
{
    // Hospital → Blood requests → "Request blood".
    public class HospitalRequestForm
    {
        public string Type { get; set; } = "";
        public int Units { get; set; }
        public string Priority { get; set; } = "Normal";   // Normal | High | Urgent
        public DateTimeOffset? NeedBy { get; set; }        // "2026-12-24T15:00:00.000Z"
        public string? Note { get; set; }
    }

    // "Help them": how many units we send.
    public class HospitalHelpForm
    {
        public int Units { get; set; }
    }

    // The next step of a help.
    public class HospitalHelpActionForm
    {
        public string Action { get; set; } = "";           // sent | received | cancel
    }

    // One chat message to the other hospital.
    public class HospitalMessageForm
    {
        public string Text { get; set; } = "";
    }
}

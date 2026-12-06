namespace BloodLink.Models.Forms
{
    // Booking form on the Hall page (hall.js).
    // It is sent as "multipart/form-data" (like an HTML form with files), not as JSON,
    // because it carries the uploaded documents.
    public class HallBookingForm
    {
        public int HallId { get; set; }
        public string Organization { get; set; } = "";
        public string ContactName { get; set; } = "";
        public string Email { get; set; } = "";
        public string Phone { get; set; } = "";
        public string EventType { get; set; } = "";
        public string EventDate { get; set; } = "";
        public int Attendees { get; set; }
        public string? EventTime { get; set; }
        public string? Description { get; set; }

        // The documents: Files[0] goes with Labels[0], Files[1] with Labels[1], ...
        public List<IFormFile> Files { get; set; } = new();
        public List<string> Labels { get; set; } = new();
    }

    // Admin decision on a booking / report / account / user.
    public class AdminDecisionForm
    {
        public string Action { get; set; } = "";
        public string? Note { get; set; }
    }
}

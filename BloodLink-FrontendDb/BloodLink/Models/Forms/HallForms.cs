namespace BloodLink.Models.Forms
{
    // Admin decision on a booking / report / account / user.
    public class AdminDecisionForm
    {
        public string Action { get; set; } = "";
        public string? Note { get; set; }
    }
}

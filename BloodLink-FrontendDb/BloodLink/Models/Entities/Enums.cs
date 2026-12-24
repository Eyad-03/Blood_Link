namespace BloodLink.Models.Entities
{
    // All enums are stored in the database as text (see BloodLinkDbContext).

    // ConferenceSupervisor = "Conference supervisor": receives the hall booking requests and approves / rejects them.
    public enum UserRole { Donor, Recipient, Hospital, Admin, ConferenceSupervisor }

    public enum AccountStatus { Active, Suspended }

    public enum BloodType { APositive, ANegative, BPositive, BNegative, ABPositive, ABNegative, OPositive, ONegative }

    public enum OrganizationType { Hospital, BloodDonationCenter, MedicalCenter }

    public enum OrganizationStatus { Pending, Active, Rejected }

    public enum RequestPriority { Normal, High, Urgent }

    public enum BloodRequestStatus { Pending, Accepted, Declined, Completed, Cancelled }

    // A hospital asks other hospitals for blood. Expired = the deadline passed before it was covered.
    public enum HospitalRequestStatus { Open, Completed, Cancelled, Expired }

    // A hospital that helps with a request: it accepted, sent the blood, and the other hospital received it.
    public enum HospitalHelpStatus { Accepted, OnTheWay, Received, Cancelled }

    public enum ChatSender { System, Donor, Recipient }

    public enum AppointmentStatus { Pending, Approved, Declined, Completed, Cancelled }

    public enum EligibilityState { Idle, Ok, Review, Blocked }

    public enum DonationRecordStatus { PendingVerification, Verified }

    public enum HallBookingStatus { PendingApproval, Approved, Paid, Rejected, Completed }

    // A request to add a new hall to the site (reviewed by the conference supervisor).
    public enum VenueRequestStatus { Pending, Approved, Rejected }

    public enum AdPlan { Basic, Featured, Premium }

    public enum ReportPriority { Low, Medium, High }

    public enum ReportStatus { New, InReview, Resolved }
}

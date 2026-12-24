using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.Entities
{
    // A hospital that is short of blood asks the other hospitals for units (Hospital → Blood requests).
    // Not the same as BloodRequest, where a patient asks one donor.
    public class HospitalRequest
    {
        public int Id { get; set; }

        // The hospital that needs the blood.
        public int OrganizationId { get; set; }
        public Organization Organization { get; set; } = null!;

        public BloodType BloodType { get; set; }

        public int Units { get; set; }

        public RequestPriority Priority { get; set; } = RequestPriority.Normal;

        // The blood is needed before this time (UTC).
        public DateTime NeedBy { get; set; }

        [MaxLength(300)]
        public string? Note { get; set; }

        public HospitalRequestStatus Status { get; set; } = HospitalRequestStatus.Open;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        // More than one hospital can help with the same request.
        public ICollection<HospitalHelp> Helps { get; set; } = new List<HospitalHelp>();
    }

    // One hospital sends some of the units of a request.
    // Accepted → OnTheWay → Received. The stock of both hospitals changes when the blood is received.
    public class HospitalHelp
    {
        public int Id { get; set; }

        public int HospitalRequestId { get; set; }
        public HospitalRequest HospitalRequest { get; set; } = null!;

        // The hospital that sends the blood.
        public int OrganizationId { get; set; }
        public Organization Organization { get; set; } = null!;

        public int Units { get; set; }

        public HospitalHelpStatus Status { get; set; } = HospitalHelpStatus.Accepted;

        public DateTime AcceptedAt { get; set; } = DateTime.UtcNow;
        public DateTime? SentAt { get; set; }
        public DateTime? ReceivedAt { get; set; }

        public ICollection<HospitalHelpMessage> Messages { get; set; } = new List<HospitalHelpMessage>();
    }

    // The chat between the two hospitals of one help.
    public class HospitalHelpMessage
    {
        public int Id { get; set; }

        public int HospitalHelpId { get; set; }
        public HospitalHelp HospitalHelp { get; set; } = null!;

        // The hospital that wrote the message.
        public int OrganizationId { get; set; }
        public Organization Organization { get; set; } = null!;

        [Required, MaxLength(500)]
        public string Text { get; set; } = string.Empty;

        public DateTime SentAt { get; set; } = DateTime.UtcNow;

        // Null until the other hospital opens the chat (used for the "new messages" badge).
        public DateTime? ReadAt { get; set; }
    }
}

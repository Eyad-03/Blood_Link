using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.Entities
{
    // A request to ADD a new hall to the site (the "List your venue" button on the Hall page).
    // The conference supervisor reviews it:
    //   approve → a new Hall is created and appears on the Hall page for booking
    //   reject  → the owner sees the reason in "My Requests"
    public class VenueRequest
    {
        public int Id { get; set; }

        // The account that sent the request.
        public int? RequestedById { get; set; }
        public User? RequestedBy { get; set; }

        // ---- The venue ----
        [Required, MaxLength(150)]
        public string Name { get; set; } = string.Empty;

        [Required, MaxLength(150)]
        public string OwnerName { get; set; } = string.Empty;      // the entity that owns the hall

        [Required, MaxLength(60)]
        public string EntityType { get; set; } = string.Empty;     // University, Community center…

        [Required, MaxLength(60)]
        public string Governorate { get; set; } = string.Empty;

        [Required, MaxLength(200)]
        public string Location { get; set; } = string.Empty;

        public int Capacity { get; set; }

        public decimal Price { get; set; }                         // JOD per event / day

        [MaxLength(300)]
        public string? SupportedEvents { get; set; }               // comma separated: Conference,Workshop

        [MaxLength(300)]
        public string? Features { get; set; }                      // comma separated: Projector,Wi-Fi

        [MaxLength(1000)]
        public string? Description { get; set; }

        // ---- Contact person ----
        [Required, MaxLength(100)]
        public string ContactName { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? ContactRole { get; set; }                   // e.g. "Facilities manager"

        [Required, MaxLength(256)]
        public string Email { get; set; } = string.Empty;

        [Required, MaxLength(30)]
        public string Phone { get; set; } = string.Empty;

        // ---- Bank details: where the hall's 70% of every booking is paid ----
        [Required, MaxLength(100)]
        public string BankAccountHolder { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string BankName { get; set; } = string.Empty;

        [Required, MaxLength(34)]
        public string Iban { get; set; } = string.Empty;

        [MaxLength(11)]
        public string? SwiftCode { get; set; }

        // The cover photo (shown on the Hall page after approval): "venue-3/cover.jpg"
        [Required, MaxLength(260)]
        public string PhotoPath { get; set; } = string.Empty;

        // ---- Review ----
        public VenueRequestStatus Status { get; set; } = VenueRequestStatus.Pending;

        [MaxLength(500)]
        public string? SupervisorNote { get; set; }

        // The hall that was created when the request was approved.
        public int? HallId { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? ReviewedAt { get; set; }

        public ICollection<VenueRequestDocument> Documents { get; set; } = new List<VenueRequestDocument>();
    }

    // One uploaded file of a venue request (ownership proof, registration, safety certificate…).
    public class VenueRequestDocument
    {
        public int Id { get; set; }

        public int VenueRequestId { get; set; }
        public VenueRequest VenueRequest { get; set; } = null!;

        [Required, MaxLength(120)]
        public string Label { get; set; } = string.Empty;

        [Required, MaxLength(260)]
        public string FilePath { get; set; } = string.Empty;
    }
}

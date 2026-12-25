using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.Entities
{
    // The hospital asks a doctor to draw blood from a donor who arrived.
    //   Assigned → Drawing → Drawn (or Failed, when the doctor couldn't draw)
    // The donor came from a booked visit (AppointmentId) or from a patient's request (BloodRequestId).
    // Only one of the two is filled.
    public class BloodDraw
    {
        public int Id { get; set; }

        public int OrganizationId { get; set; }
        public Organization Organization { get; set; } = null!;

        public int DoctorId { get; set; }
        public User Doctor { get; set; } = null!;

        public int? AppointmentId { get; set; }
        public DonationAppointment? Appointment { get; set; }

        public int? BloodRequestId { get; set; }
        public BloodRequest? BloodRequest { get; set; }

        public DrawStatus Status { get; set; } = DrawStatus.Assigned;

        // The doctor writes these when the draw is finished.
        public int? Units { get; set; }
        [MaxLength(300)]
        public string? Note { get; set; }      // Failed: the reason

        public DateTime AssignedAt { get; set; } = DateTime.UtcNow;
        public DateTime? StartedAt { get; set; }
        public DateTime? FinishedAt { get; set; }

        // ---- Short names for the pages (not saved in the database) ----
        public string DonorName => Appointment?.DonorName ?? BloodRequest!.Donor.FullName;
        public BloodType? BloodType => Appointment?.BloodType ?? BloodRequest!.Donor.BloodType ?? BloodRequest!.BloodType;
        public RequestPriority Priority => BloodRequest?.Priority ?? RequestPriority.Normal;

        // The hospital did not complete or cancel the visit yet.
        public bool IsActive => Appointment?.Status == AppointmentStatus.Approved || BloodRequest?.Status == BloodRequestStatus.Accepted;
    }
}

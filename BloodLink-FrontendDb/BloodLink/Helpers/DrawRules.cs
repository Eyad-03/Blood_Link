using BloodLink.Data;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Helpers
{
    // The hospital assigns a donor to a doctor, and the doctor draws the blood.
    // Both hospital pages (Appointments and Walk-in donors) use this class, so the rules are in one place.
    public static class DrawRules
    {
        public const int MaxUnits = 2;   // the most units one donor can give in one visit

        // The donor is with the doctor now.
        public static bool WithDoctor(BloodDraw? draw)
        {
            return draw != null && (draw.Status == DrawStatus.Assigned || draw.Status == DrawStatus.Drawing);
        }

        // The doctor finished, so the hospital can complete the donation.
        public static bool IsDrawn(BloodDraw? draw)
        {
            return draw != null && draw.Status == DrawStatus.Drawn;
        }

        // The doctor already started: the visit can't be cancelled any more.
        public static bool HasStarted(BloodDraw? draw)
        {
            return draw != null && (draw.Status == DrawStatus.Drawing || draw.Status == DrawStatus.Drawn);
        }

        // The day the blood was taken.
        public static DateOnly DayOf(BloodDraw draw)
        {
            return DateOnly.FromDateTime(DateTime.SpecifyKind(draw.FinishedAt!.Value, DateTimeKind.Utc).ToLocalTime());
        }

        // The newest draw of one appointment / one patient request (null = no doctor yet).
        public static BloodDraw? OfAppointment(BloodLinkDbContext db, int appointmentId)
        {
            return db.BloodDraws.Where(d => d.AppointmentId == appointmentId).OrderByDescending(d => d.Id).FirstOrDefault();
        }

        public static BloodDraw? OfRequest(BloodLinkDbContext db, int requestId)
        {
            return db.BloodDraws.Where(d => d.BloodRequestId == requestId).OrderByDescending(d => d.Id).FirstOrDefault();
        }

        // All the appointments of a hospital:  appointment id → its newest draw.
        public static Dictionary<int, BloodDraw> ByAppointment(BloodLinkDbContext db, int orgId)
        {
            var result = new Dictionary<int, BloodDraw>();
            var draws = db.BloodDraws.Include(d => d.Doctor).Where(d => d.OrganizationId == orgId && d.AppointmentId != null).OrderBy(d => d.Id);
            foreach (var d in draws) result[d.AppointmentId!.Value] = d;   // a newer draw takes the place of the older one
            return result;
        }

        // The same for the walk-in donors:  request id → its newest draw.
        public static Dictionary<int, BloodDraw> ByRequest(BloodLinkDbContext db, int orgId)
        {
            var result = new Dictionary<int, BloodDraw>();
            var draws = db.BloodDraws.Include(d => d.Doctor).Where(d => d.OrganizationId == orgId && d.BloodRequestId != null).OrderBy(d => d.Id);
            foreach (var d in draws) result[d.BloodRequestId!.Value] = d;
            return result;
        }

        // The draws with everything the pages read (the donor, the patient, the health answers).
        public static IQueryable<BloodDraw> WithDetails(BloodLinkDbContext db)
        {
            return db.BloodDraws
                .Include(d => d.Doctor)
                .Include(d => d.Appointment).ThenInclude(a => a!.Donor)
                .Include(d => d.BloodRequest).ThenInclude(r => r!.Donor)
                .Include(d => d.BloodRequest).ThenInclude(r => r!.Recipient);
        }

        // The draws that wait for a doctor or are open now, for one hospital.
        public static List<BloodDraw> OpenDraws(BloodLinkDbContext db, int orgId)
        {
            return WithDetails(db)
                .Where(d => d.OrganizationId == orgId && (d.Status == DrawStatus.Assigned || d.Status == DrawStatus.Drawing))
                .ToList()
                .Where(d => d.IsActive)
                .ToList();
        }

        // The active doctors of a hospital, for the "Assign a doctor" list. The one with fewer donors comes first.
        public static List<DoctorChoice> Doctors(BloodLinkDbContext db, int orgId)
        {
            var open = OpenDraws(db, orgId);
            return db.Users
                .Where(u => u.OrganizationId == orgId && u.Role == UserRole.Doctor && u.Status == AccountStatus.Active)
                .ToList()
                .Select(u => new DoctorChoice { Id = u.Id, Name = u.FullName, DonorsNow = open.Count(d => d.DoctorId == u.Id) })
                .OrderBy(d => d.DonorsNow).ThenBy(d => d.Name)
                .ToList();
        }

        // Gives the donor to a doctor. "now" = the newest draw of this visit (null = this is the first doctor).
        // Returns the problem as a text, or null when everything is fine. The caller must call SaveChanges.
        public static string? Assign(BloodLinkDbContext db, int orgId, int? doctorId, User donor, BloodDraw? now, int? appointmentId = null, int? requestId = null)
        {
            // Only an active doctor of the same hospital.
            var doctor = db.Users.FirstOrDefault(u => u.Id == doctorId && u.OrganizationId == orgId && u.Role == UserRole.Doctor && u.Status == AccountStatus.Active);
            if (doctor == null) return "Please choose a doctor.";
            if (IsDrawn(now)) return "The blood is already drawn. You can complete the donation.";
            if (DonationRules.IsResting(donor)) return $"This donor donated recently and can donate again from {donor.AvailableAgainOn:d MMM yyyy}.";

            // The same donor can have a booked visit and a patient's request: draw the blood only once.
            bool another = WithDetails(db)
                .Where(d => d.Status != DrawStatus.Failed && (d.Appointment!.DonorId == donor.Id || d.BloodRequest!.DonorId == donor.Id))
                .ToList()
                .Any(d => d.IsActive && d.Id != now?.Id);
            if (another) return "This donor is already with a doctor for another visit.";

            if (WithDoctor(now))
            {
                // Another doctor takes the donor, and starts from the beginning.
                now!.DoctorId = doctor.Id;
                now.Status = DrawStatus.Assigned;
                now.AssignedAt = DateTime.UtcNow;
                now.StartedAt = null;
            }
            else
            {
                // The first doctor, or a new try after "Couldn't draw" (the old one stays in the doctor's history).
                db.BloodDraws.Add(new BloodDraw { OrganizationId = orgId, DoctorId = doctor.Id, AppointmentId = appointmentId, BloodRequestId = requestId });
            }
            return null;
        }
    }
}

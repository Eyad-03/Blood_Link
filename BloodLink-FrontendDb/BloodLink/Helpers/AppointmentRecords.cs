using BloodLink.Data;
using BloodLink.Models.Entities;

namespace BloodLink.Helpers
{
    // The donation record of an appointment, in one place:
    //   the hospital approves the appointment → a record waits in "Donation verification"
    //   the donor comes and the hospital presses Verify → the record is verified and the appointment is completed
    //   the appointment is cancelled → the waiting record is removed
    // The methods don't save: the controller calls SaveChanges.
    public static class AppointmentRecords
    {
        // The donations that really happened. The record of an approved appointment doesn't count yet,
        // so every page that counts donations uses this list and not db.DonationRecords.
        public static IQueryable<DonationRecord> RealDonations(BloodLinkDbContext db)
        {
            return db.DonationRecords.Where(r => r.AppointmentId == null || r.Appointment!.Status != AppointmentStatus.Approved);
        }

        // Approved → add the waiting record. If it is already there (the time was changed), only the date changes.
        public static DonationRecord AddWaiting(DonationAppointment a, BloodLinkDbContext db)
        {
            var record = db.DonationRecords.FirstOrDefault(r => r.AppointmentId == a.Id);
            if (record == null)
            {
                record = new DonationRecord
                {
                    OrganizationId = a.OrganizationId,
                    DonorId = a.DonorId,
                    DonorName = a.DonorName,
                    DonorEmail = (a.DonorEmail ?? db.Users.Find(a.DonorId)?.Email)?.ToLower(),
                    RecipientName = "Blood bank stock",
                    BloodType = a.BloodType,
                    Units = 1,
                    Status = DonationRecordStatus.PendingVerification,
                    AppointmentId = a.Id,
                    Notes = "Appointment " + a.Id
                };
                db.DonationRecords.Add(record);
            }
            record.DonationDate = a.ConfirmedDate ?? a.RequestedDate;
            return record;
        }

        // Appointments that were approved before this feature existed have no record yet.
        // Called when the site starts (Program.cs). The second time there is nothing to add.
        public static void AddMissing(BloodLinkDbContext db)
        {
            var missing = db.DonationAppointments
                .Where(a => a.Status == AppointmentStatus.Approved && !db.DonationRecords.Any(r => r.AppointmentId == a.Id))
                .ToList();
            foreach (var a in missing) AddWaiting(a, db);
            db.SaveChanges();
        }

        // Cancelled → there is no donation to verify.
        public static void RemoveWaiting(DonationAppointment a, BloodLinkDbContext db)
        {
            var record = db.DonationRecords.FirstOrDefault(r => r.AppointmentId == a.Id && r.Status == DonationRecordStatus.PendingVerification);
            if (record != null) db.DonationRecords.Remove(record);
        }

        // The donor came and donated.
        public static void Complete(DonationAppointment a, bool addStock, BloodLinkDbContext db)
        {
            // 1. The appointment is finished, and the donor gets a thank-you message.
            a.Status = AppointmentStatus.Completed;
            a.DonorNotified = false;
            a.UpdatedAt = DateTime.UtcNow;

            // 2. The record is verified. It counts on the donor's profile from now on.
            var record = AddWaiting(a, db);
            record.Status = DonationRecordStatus.Verified;

            // 3. The donor rests for 3 months.
            var donor = db.Users.Find(a.DonorId);
            if (donor != null) DonationRules.MarkDonated(donor, record.DonationDate);

            // 4. One more unit in the blood stock.
            if (!addStock) return;
            var stock = db.BloodInventory.FirstOrDefault(i => i.OrganizationId == a.OrganizationId && i.BloodType == a.BloodType);
            if (stock == null)
            {
                stock = new BloodInventory { OrganizationId = a.OrganizationId, BloodType = a.BloodType, Units = 0 };
                db.BloodInventory.Add(stock);
            }
            stock.Units += 1;
            stock.UpdatedAt = DateTime.UtcNow;
        }
    }
}

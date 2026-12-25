using BloodLink.Models.Entities;
using Microsoft.AspNetCore.Identity;

namespace BloodLink.Data
{
    // Adds demo accounts the first time the app runs (only when the Users table is empty),
    // so you can sign in and try every page straight away.
    //
    //   Admin      admin@bloodlink.jo      / Admin@123
    //   Conference supervisor  conference@bloodlink.jo / Conference@123
    //   Hospital   hospital@alhayat.jo     / Hospital@123   (Al Hayat Hospital)
    //              hospital@jerashfamily.jo / Hospital@123  (Jerash Family Hospital, to try the blood requests)
    //   Doctors    rana@alhayat.jo, majd@alhayat.jo (Al Hayat), sami@jerashfamily.jo (Jerash Family) / Doctor@123
    //   Recipient  ahmad@example.com       / Recipient@123
    //   Donors     lina@example.com, omar@example.com, ...  / Donor@123
    public static class DbInitializer
    {
        public static void Seed(BloodLinkDbContext db)
        {
            AddDemoData(db);
            AddConferenceSupervisor(db);   // runs every time, adds the account only if it is missing
            AddSecondHospital(db);         // same: only once
            AddDoctors(db);                // same: only once
            RemoveWaitingRecords(db);
        }

        private static void AddDemoData(BloodLinkDbContext db)
        {
            if (db.Users.Any()) return;   // already seeded

            var hasher = new PasswordHasher<User>();
            User NewUser(string name, string email, string password, UserRole role)
            {
                var user = new User { FullName = name, Email = email, Role = role, Status = AccountStatus.Active };
                user.PasswordHash = hasher.HashPassword(user, password);
                return user;
            }

            // ---- Admin, hospital staff and a recipient ----
            db.Users.Add(NewUser("BloodLink Admin", "admin@bloodlink.jo", "Admin@123", UserRole.Admin));

            var staff = NewUser("Hospital Admin", "hospital@alhayat.jo", "Hospital@123", UserRole.Hospital);
            staff.OrganizationId = 1;   // Al Hayat Hospital (added by SeedData)
            staff.City = "Irbid";
            db.Users.Add(staff);

            var recipient = NewUser("Ahmad Saleh", "ahmad@example.com", "Recipient@123", UserRole.Recipient);
            recipient.City = "Irbid";
            recipient.Phone = "+962 7 9000 2001";
            recipient.BloodType = BloodType.ONegative;
            db.Users.Add(recipient);

            // ---- Donors (same people as the old demo map) ----
            var donors = new (string Name, string Email, string City, string Area, BloodType Type, bool Available, double Lat, double Lng)[]
            {
                ("Lina Khalil", "lina@example.com", "Irbid", "University Street", BloodType.OPositive, true, 32.5355, 35.8515),
                ("Omar Haddad", "omar@example.com", "Irbid", "Al-Hashmi", BloodType.APositive, true, 32.5482, 35.8578),
                ("Sara Nasser", "sara@example.com", "Amman", "Khalda", BloodType.BPositive, false, 31.9952, 35.8427),
                ("Yazan Saleh", "yazan@example.com", "Irbid", "Al-Barha", BloodType.OPositive, true, 32.5512, 35.8394),
                ("Maya Ibrahim", "maya@example.com", "Amman", "Shmeisani", BloodType.ABPositive, true, 31.9648, 35.8967),
                ("Adam Faris", "adam@example.com", "Zarqa", "New Zarqa", BloodType.ANegative, false, 32.0728, 36.0942),
                ("Noor Samir", "noor@example.com", "Irbid", "Al-Husun", BloodType.ONegative, true, 32.4851, 35.8765),
                ("Kareem Adel", "kareem@example.com", "Amman", "Jubaiha", BloodType.BNegative, true, 32.0184, 35.8721),
                ("Hala Mahmoud", "hala@example.com", "Irbid", "Downtown", BloodType.ABNegative, false, 32.5556, 35.8501),
                ("Tareq Amin", "tareq@example.com", "Amman", "Abdoun", BloodType.OPositive, true, 31.9498, 35.8831),
                ("Dana Rami", "dana@example.com", "Zarqa", "Prince Hasan", BloodType.APositive, true, 32.0833, 36.1056),
                ("Zaid Fawzi", "zaid@example.com", "Irbid", "Al-Naseem", BloodType.BPositive, true, 32.5422, 35.8664)
            };
            foreach (var d in donors)
            {
                var donor = NewUser(d.Name, d.Email, "Donor@123", UserRole.Donor);
                donor.City = d.City;
                donor.Area = d.Area;
                donor.BloodType = d.Type;
                donor.IsAvailable = d.Available;
                donor.Latitude = d.Lat;
                donor.Longitude = d.Lng;
                donor.ShareLocation = true;
                db.Users.Add(donor);
            }

            // ---- Two ads from Al Hayat Hospital so the Ads page is not empty ----
            var today = DateOnly.FromDateTime(DateTime.Now);
            db.Advertisements.Add(new Advertisement
            {
                OrganizationId = 1, Title = "Community blood donation drive", Department = "Blood bank",
                Category = "Blood donation drive", Badge = "Donate",
                Description = "Help us restock O-, A- and B- blood. Every donor receives a free blood-type and hemoglobin check. Please eat beforehand and bring a valid ID.",
                EventDate = today.AddDays(3), StartTime = new TimeOnly(10, 0), EndTime = new TimeOnly(17, 0),
                Location = "Blood bank, ground floor", Phone = "+962 2 700 0000",
                Plan = AdPlan.Featured, StartDate = today.AddDays(-2), EndDate = today.AddDays(11),
                Fee = 50, Vat = 8, TotalPaid = 58, Views = 120
            });
            db.Advertisements.Add(new Advertisement
            {
                OrganizationId = 1, Title = "Free orthopedic consultation day", Department = "Orthopedics",
                Category = "Free consultation day", Badge = "Free",
                Description = "Meet our orthopedic consultants for a free assessment of knee, back, shoulder and joint pain. Bring any previous X-rays or reports.",
                EventDate = today.AddDays(6), StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(14, 0),
                Location = "Outpatient clinics, 2nd floor", Phone = "+962 2 700 0000", BookingRequired = true,
                Plan = AdPlan.Premium, StartDate = today.AddDays(-1), EndDate = today.AddDays(28),
                Fee = 90, Vat = 14.40m, TotalPaid = 104.40m, Views = 260
            });

            db.SaveChanges();
        }

        // For a short time, approving an appointment added a waiting donation record before the donor came.
        // Now the record is added when the hospital presses "Mark completed", so the waiting ones are removed.
        private static void RemoveWaitingRecords(BloodLinkDbContext db)
        {
            var waiting = db.DonationRecords
                .Where(r => r.Status == DonationRecordStatus.PendingVerification
                    && r.Appointment != null && r.Appointment.Status == AppointmentStatus.Approved)
                .ToList();
            db.DonationRecords.RemoveRange(waiting);
            db.SaveChanges();
        }

        // The demo "conference supervisor" (handles hall booking requests).
        // It is added on its own, so databases that were created before this role also get it.
        private static void AddConferenceSupervisor(BloodLinkDbContext db)
        {
            const string email = "conference@bloodlink.jo";
            if (db.Users.Any(u => u.Email == email)) return;

            var user = new User { FullName = "Conference Supervisor", Email = email, Role = UserRole.ConferenceSupervisor, Status = AccountStatus.Active };
            user.PasswordHash = new PasswordHasher<User>().HashPassword(user, "Conference@123");
            db.Users.Add(user);
            db.SaveChanges();
        }

        // The demo doctors. A hospital that already has a doctor does not get them,
        // so a doctor that the hospital changed is not added again.
        private static void AddDoctors(BloodLinkDbContext db)
        {
            var doctors = new (string Name, string Email, string Phone, int Hospital)[]
            {
                ("Dr. Rana Khatib", "rana@alhayat.jo", "+962 7 9000 3001", 1),
                ("Dr. Majd Samara", "majd@alhayat.jo", "+962 7 9000 3002", 1),
                ("Dr. Sami Odeh", "sami@jerashfamily.jo", "+962 7 9000 3003", 2)
            };
            var ready = db.Users.Where(u => u.Role == UserRole.Doctor).Select(u => u.OrganizationId).ToList();
            foreach (var d in doctors)
            {
                if (ready.Contains(d.Hospital) || db.Users.Any(u => u.Email == d.Email) || !db.Organizations.Any(o => o.Id == d.Hospital)) continue;

                var user = new User { FullName = d.Name, Email = d.Email, Phone = d.Phone, Role = UserRole.Doctor, Status = AccountStatus.Active, OrganizationId = d.Hospital };
                user.PasswordHash = new PasswordHasher<User>().HashPassword(user, "Doctor@123");
                db.Users.Add(user);
            }
            db.SaveChanges();
        }

        // A second hospital with its own account and stock, so you can try the blood requests
        // between hospitals (Hospital → Blood requests) from both sides.
        private static void AddSecondHospital(BloodLinkDbContext db)
        {
            const string email = "hospital@jerashfamily.jo";
            const int jerash = 2, aqaba = 3;   // added by SeedData
            if (db.Users.Any(u => u.Email == email)) return;
            if (!db.Organizations.Any(o => o.Id == jerash) || !db.Organizations.Any(o => o.Id == aqaba)) return;

            var user = new User { FullName = "Jerash Hospital Admin", Email = email, Role = UserRole.Hospital, Status = AccountStatus.Active, City = "Jerash", OrganizationId = jerash };
            user.PasswordHash = new PasswordHasher<User>().HashPassword(user, "Hospital@123");
            db.Users.Add(user);

            if (!db.BloodInventory.Any(i => i.OrganizationId == jerash))
            {
                var stock = new (BloodType Type, int Units)[]
                {
                    (BloodType.OPositive, 40), (BloodType.ONegative, 34), (BloodType.APositive, 6), (BloodType.ANegative, 22),
                    (BloodType.BPositive, 31), (BloodType.BNegative, 27), (BloodType.ABPositive, 18), (BloodType.ABNegative, 9)
                };
                foreach (var s in stock)
                    db.BloodInventory.Add(new BloodInventory { OrganizationId = jerash, BloodType = s.Type, Units = s.Units });
            }

            db.HospitalRequests.Add(new HospitalRequest { OrganizationId = jerash, BloodType = BloodType.APositive, Units = 10, Priority = RequestPriority.Urgent, NeedBy = DateTime.UtcNow.AddDays(2), Note = "Surgery tomorrow morning" });
            db.HospitalRequests.Add(new HospitalRequest { OrganizationId = aqaba, BloodType = BloodType.OPositive, Units = 8, Priority = RequestPriority.Normal, NeedBy = DateTime.UtcNow.AddDays(5) });
            db.SaveChanges();
        }
    }
}

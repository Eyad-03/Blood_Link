using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // "Donor directory": the donors who gave blood at this hospital. The hospital can email them.
    public class HospitalDonorsController : HospitalBaseController
    {
        private readonly EmailSender emailSender;

        public HospitalDonorsController(BloodLinkDbContext db, EmailSender emailSender) : base(db)
        {
            this.emailSender = emailSender;
        }

        // GET: /HospitalDonors?type=A%2B&availability=Available&search=irbid
        public IActionResult Index(string? type, string? availability, string? search, int page = 1)
        {
            var all = MyDonors();
            var found = Filter(all, type, availability, search);
            return View(new HospitalDonorsViewModel
            {
                Total = all.Count,
                Available = found.Count(d => d.Available),
                Rows = OnePage(found, page),
                Type = type,
                Availability = availability,
                Search = search
            });
        }

        // POST: /HospitalDonors/Email
        // One donor (email is not empty), or all the donors that the filters show.
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Email(string? email, string? type, string? availability, string? search)
        {
            var donors = Filter(MyDonors(), type, availability, search);
            if (!string.IsNullOrEmpty(email)) donors = donors.Where(d => d.Email == email).ToList();

            // Donors who rest after a donation don't get an email.
            var available = donors.Where(d => d.Available).ToList();
            int skipped = donors.Count - available.Count;

            if (!emailSender.IsSetUp) ShowMessage("Email sending is not set up yet (appsettings.json → Email).");
            else if (donors.Count == 0) ShowMessage("No donors match the current filters.");
            else if (available.Count == 0) ShowMessage("None of these donors is available right now.");
            else SendEmails(available, skipped, type);

            return GoBack("/HospitalDonors");
        }

        // Every donor gets their own email.
        private void SendEmails(List<HospitalDonor> donors, int skipped, string? bloodType)
        {
            var hospital = db.Organizations.Find(MyOrgId)!;
            int sent = 0, failed = 0;
            foreach (var donor in donors)
            {
                try
                {
                    emailSender.Send(donor.Email, $"{hospital.Name} needs blood donors", EmailText(hospital, donor.Name, bloodType));
                    sent++;
                }
                catch (Exception)
                {
                    failed++;   // e.g. wrong SMTP password or the mail server is down
                }
            }

            if (sent == 0)
            {
                ShowMessage("The emails could not be sent. Check the Email settings.");
                return;
            }
            string message = sent == 1 ? "Email sent to 1 donor" : $"Email sent to {sent} donors";
            if (skipped > 0) message += $" · {skipped} not available (skipped)";
            if (failed > 0) message += $" · {failed} failed";
            ShowSuccess(message + ".");
        }

        // ---------------- The list ----------------

        private static List<HospitalDonor> Filter(List<HospitalDonor> donors, string? type, string? availability, string? search)
        {
            if (!string.IsNullOrEmpty(type)) donors = donors.Where(d => d.BloodType == type).ToList();
            if (!string.IsNullOrEmpty(availability)) donors = donors.Where(d => d.Available == (availability == "Available")).ToList();
            if (!string.IsNullOrWhiteSpace(search))
                donors = donors.Where(d => $"{d.Name} {d.Email} {d.BloodType} {d.Location}".Contains(search.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            return donors;
        }

        // Built from the verified donation records of my hospital: one row for each donor email.
        private List<HospitalDonor> MyDonors()
        {
            int orgId = MyOrgId;
            var records = db.DonationRecords
                .Where(r => r.OrganizationId == orgId && r.Status == DonationRecordStatus.Verified && r.DonorEmail != null)
                .ToList();

            var result = new List<HospitalDonor>();
            foreach (var group in records.GroupBy(r => r.DonorEmail!.ToLower()))
            {
                var last = group.OrderByDescending(r => r.DonationDate).First();
                var user = db.Users.FirstOrDefault(u => u.Email == group.Key);

                var donor = new HospitalDonor
                {
                    Name = user?.FullName ?? last.DonorName,
                    Email = group.Key,
                    BloodType = Format.Blood(last.BloodType),
                    LastDonation = last.DonationDate,
                    Donations = group.Count()
                };

                if (user != null)
                {
                    // Registered donor: use the city and the availability from the account.
                    donor.Location = string.Join(", ", new[] { user.Area, user.City }.Where(x => !string.IsNullOrEmpty(x)));
                    donor.Available = user.IsAvailable && user.Status == AccountStatus.Active;
                    donor.AvailableAgainOn = user.AvailableAgainOn;
                }
                else
                {
                    // No account: available again 3 months after the last donation here.
                    var again = last.DonationDate.AddMonths(DonationRules.RestMonths);
                    donor.Available = again <= Today;
                    donor.AvailableAgainOn = donor.Available ? null : again;
                }
                result.Add(donor);
            }
            return result.OrderBy(d => d.Name).ToList();
        }

        // ---------------- The email ----------------

        private static string EmailText(Organization hospital, string donorName, string? bloodType)
        {
            // Encode = letters like < and > can't break the HTML of the email.
            string Encode(string? text) => System.Net.WebUtility.HtmlEncode(text ?? "");
            string need = string.IsNullOrWhiteSpace(bloodType) ? "blood" : $"<b>{Encode(bloodType)}</b> blood";
            return $@"
<div style=""font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b1c28"">
  <h2 style=""color:#c91835;margin-bottom:4px"">♥ BloodLink</h2>
  <p>Hello {Encode(donorName)},</p>
  <p><b>{Encode(hospital.Name)}</b> urgently needs {need} donors. You donated with us before —
     if you feel well and are able to donate again, we would be very grateful.</p>
  <p>📍 {Encode(hospital.Address ?? hospital.City)}<br>📞 {Encode(hospital.Phone)}</p>
  <p>You can book a donation appointment on BloodLink, or contact the hospital directly.</p>
  <p style=""color:#7a7b8d;font-size:12px"">Please only donate if you meet the medical requirements and at least 3 months have passed since your last donation.</p>
  <p>Thank you for saving lives.<br>{Encode(hospital.Name)} — BloodLink</p>
</div>";
        }
    }
}

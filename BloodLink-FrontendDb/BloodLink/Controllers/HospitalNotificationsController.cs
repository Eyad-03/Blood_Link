using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The bell of the hospital dashboard. notifications.js asks for the list every minute
    // without reloading the page, so this action returns JSON.
    public class HospitalNotificationsController : HospitalBaseController
    {
        private readonly List<NotificationItem> items = new();

        public HospitalNotificationsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalNotifications
        public IActionResult Index()
        {
            AddDoctors();
            AddStock();
            AddAppointments();
            AddWalkIns();
            AddOthers();
            AddBloodRequests();
            return Json(items);
        }

        // The Id changes when something new happens, so the browser shows it as a new notification.
        private void Add(string id, string icon, string tone, string title, string text, string href, DateTime? time = null)
        {
            items.Add(new NotificationItem { Id = id, Icon = icon, Tone = tone, Title = title, Text = text, Href = href, Time = Format.Iso(time) });
        }

        // 0. The doctor finished (or couldn't draw): the hospital has to continue.
        private void AddDoctors()
        {
            var visits = DrawRules.ByAppointment(db, MyOrgId).Values.Select(d => d.Id);
            var walkIns = DrawRules.ByRequest(db, MyOrgId).Values.Select(d => d.Id);
            var newest = visits.Concat(walkIns).ToList();   // an old "couldn't draw" is not news any more

            var done = DrawRules.WithDetails(db).Where(d => newest.Contains(d.Id) && d.FinishedAt != null).OrderByDescending(d => d.FinishedAt).ToList();
            foreach (var d in done.Where(d => d.IsActive))
            {
                bool drawn = d.Status == DrawStatus.Drawn;
                string page = d.AppointmentId != null ? $"/HospitalAppointments?open={d.AppointmentId}" : $"/HospitalWalkIns?open={d.BloodRequestId}";
                Add($"draw-{d.Id}-{d.Status}", drawn ? "✓" : "✕", drawn ? "green" : "red",
                    drawn ? $"{d.DonorName}'s blood is drawn" : $"{d.DonorName}'s blood couldn't be drawn",
                    drawn ? $"{d.Doctor.FullName} · {Format.Units(d.Units ?? 0)}" : d.Doctor.FullName, page, d.FinishedAt);
            }
        }

        // 1. Blood types with less than 15 units.
        private void AddStock()
        {
            foreach (string type in Format.BloodTypes)
            {
                int units = HospitalExchange.StockOf(db, MyOrgId, Format.ParseBlood(type)!.Value);
                if (units < HospitalExchange.MinimumStock)
                    Add($"low-{type}-{units}", "🩸", "red", $"{type} is running low", $"Only {units} units left", "/Hospital#inventory");
            }
        }

        // 2. New appointment requests from donors.
        private void AddAppointments()
        {
            int id = MyOrgId;
            var waiting = db.DonationAppointments.Where(a => a.OrganizationId == id && a.Status == AppointmentStatus.Pending)
                .OrderByDescending(a => a.CreatedAt).ToList();
            foreach (var a in waiting)
                Add($"appt-{a.Id}", "📅", "amber", "New appointment request",
                    $"{a.DonorName} · {Format.Date(a.RequestedDate)} {Format.Time(a.RequestedTime)}", $"/HospitalAppointments?open={a.Id}", a.CreatedAt);
        }

        // 3. Donors who accepted a patient's request at this hospital.
        private void AddWalkIns()
        {
            int id = MyOrgId;
            var coming = db.BloodRequests.Include(r => r.Donor).Include(r => r.Recipient)
                .Where(r => r.HospitalId == id && r.Status == BloodRequestStatus.Accepted && r.RespondedAt != null)
                .OrderByDescending(r => r.RespondedAt).ToList();
            foreach (var r in coming)
                Add($"walkin-{r.Id}", "🩸", r.Priority == RequestPriority.Urgent ? "red" : "amber", $"{r.Donor.FullName} is coming to donate",
                    $"{Format.Blood(r.BloodType)} · for {r.Recipient.FullName}", $"/HospitalWalkIns?open={r.Id}", r.RespondedAt);
        }

        // 4. Donation records to verify, and halls to pay.
        private void AddOthers()
        {
            int id = MyOrgId;
            int records = db.DonationRecords.Count(r => r.OrganizationId == id && r.Status != DonationRecordStatus.Verified);
            if (records > 0)
                Add($"records-{records}", "✓", "blue", records == 1 ? "1 donation record to verify" : records + " donation records to verify",
                    "Check them in Donation verification", "/HospitalRecords?status=Pending");

            int halls = db.HallBookings.Count(b => b.RequestedById == CurrentUserId && b.Status == HallBookingStatus.Approved);
            if (halls > 0)
                Add($"hall-{halls}", "🏛", "green", halls == 1 ? "1 hall booking ready for payment" : halls + " hall bookings ready for payment",
                    "Approved — pay to confirm the booking", "/HallBookings");
        }

        // 5. Blood requests between hospitals.
        private void AddBloodRequests()
        {
            var me = db.Organizations.Find(MyOrgId)!;
            HospitalExchange.CloseOldRequests(db);

            foreach (var r in HospitalExchange.Incoming(db, me))
            {
                string type = Format.Blood(r.BloodType), page = $"/HospitalRequests?open={r.Id}";
                var help = HospitalExchange.MyHelp(r, me.Id);

                if (help == null && HospitalExchange.WaitsForMe(db, r, me.Id))
                    Add($"blood-{r.Id}", "🩸", r.Priority == RequestPriority.Urgent ? "red" : "amber", $"{r.Organization.Name} needs {type}",
                        $"{HospitalExchange.UnitsLeft(r)} of {Format.Units(r.Units)} left", "/HospitalRequests", r.CreatedAt);
                if (help?.Status == HospitalHelpStatus.Received)
                    Add($"help-{help.Id}-r", "✓", "green", $"{r.Organization.Name} received your blood", $"{Format.Units(help.Units)} of {type}", page, help.ReceivedAt);
                if (help != null) AddNewMessages(help, r.Organization.Name, type, page);
            }

            foreach (var r in HospitalExchange.Mine(db, me.Id))
            {
                string type = Format.Blood(r.BloodType), page = $"/HospitalRequests?tab=mine&open={r.Id}";
                foreach (var help in r.Helps.Where(h => h.Status != HospitalHelpStatus.Cancelled))
                {
                    string text = $"{Format.Units(help.Units)} of {type}";
                    if (help.Status == HospitalHelpStatus.Accepted)
                        Add($"help-{help.Id}-a", "✓", "green", $"{help.Organization.Name} will help you", text, page, help.AcceptedAt);
                    if (help.Status == HospitalHelpStatus.OnTheWay)
                        Add($"help-{help.Id}-w", "🚚", "amber", $"Blood is on the way from {help.Organization.Name}", text, page, help.SentAt);
                    AddNewMessages(help, help.Organization.Name, type, page);
                }
            }
        }

        private void AddNewMessages(HospitalHelp help, string otherHospital, string type, string page)
        {
            int count = help.Messages.Count(m => m.OrganizationId != MyOrgId && m.ReadAt == null);
            if (count > 0)
                Add($"help-{help.Id}-m{count}", "💬", "blue", $"New message from {otherHospital}", $"{Format.Units(help.Units)} of {type}", $"{page}&chat={help.Id}");
        }
    }
}

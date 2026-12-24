using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // The hospital dashboard: the first page and the hospital profile.
    // The other pages have their own controllers:
    //   HospitalRecordsController, HospitalRequestsController, HospitalAppointmentsController, HospitalWalkInsController,
    //   HospitalDonorsController, HallBookingsController, HospitalAdsController
    public class HospitalController : HospitalBaseController
    {
        public HospitalController(BloodLinkDbContext db) : base(db) { }

        // GET: /Hospital?range=12
        // range = the period of the chart: 7 (days), 6 or 12 (months)
        public IActionResult Index(int range = 6)
        {
            int id = MyOrgId;
            if (range != 7 && range != 12) range = 6;

            // ---- 1. The hospital: its stock and its donation records ----
            var rows = db.BloodInventory.Where(i => i.OrganizationId == id).ToList();

            var model = new HospitalHomeViewModel
            {
                HospitalName = db.Organizations.Find(id)!.Name,
                Records = AppointmentRecords.RealDonations(db).Where(r => r.OrganizationId == id).ToList(),
                Range = range
            };
            foreach (string type in Format.BloodTypes)
            {
                var row = rows.FirstOrDefault(r => Format.Blood(r.BloodType) == type);
                model.Stock[type] = row?.Units ?? 0;   // no row = no blood of this type
            }

            // ---- 2. The donors who have an account on the site ----
            var donors = db.Users.Where(u => u.Role == UserRole.Donor && u.Status == AccountStatus.Active).ToList();
            model.Donors = donors.Count;
            model.AvailableDonors = donors.Count(d => d.IsAvailable);
            model.NewDonors = donors.Count(d => d.CreatedAt.ToLocalTime().Year == Today.Year && d.CreatedAt.ToLocalTime().Month == Today.Month);

            // ---- 3. The charts ----
            model.Chart = MakeChart(model.Records, range);
            for (int week = 7; week >= 0; week--)
            {
                var lastDay = Today.AddDays(-7 * week);
                model.WeeklyUnits.Add(model.Records.Where(r => r.DonationDate > lastDay.AddDays(-7) && r.DonationDate <= lastDay).Sum(r => r.Units));
            }
            return View(model);
        }

        // Counts the records of every day (range 7) or every month (range 6 or 12). Today is the last point.
        private static DonationsChart MakeChart(List<DonationRecord> records, int range)
        {
            var chart = new DonationsChart();
            for (int i = range - 1; i >= 0; i--)
            {
                var date = range == 7 ? Today.AddDays(-i) : Today.AddMonths(-i);
                var part = range == 7
                    ? records.Where(r => r.DonationDate == date).ToList()
                    : records.Where(r => r.DonationDate.Year == date.Year && r.DonationDate.Month == date.Month).ToList();

                chart.Labels.Add(date.ToString(range == 7 ? "ddd" : "MMM"));
                chart.Records.Add(part.Count);
                chart.Verified.Add(HospitalHomeViewModel.CountVerified(part));
            }
            return chart;
        }

        // GET: /Hospital/Profile
        [HttpGet]
        public IActionResult Profile()
        {
            var me = db.Organizations.Find(MyOrgId)!;
            return View(new HospitalProfileViewModel
            {
                Name = me.Name,
                Email = me.Email ?? "",
                Phone = me.Phone ?? "",
                City = me.City,
                Address = me.Address
            });
        }

        // POST: /Hospital/Profile
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Profile(HospitalProfileViewModel form)
        {
            if (!ModelState.IsValid) return View(form);   // show the form again with the errors

            var me = db.Organizations.Find(MyOrgId)!;
            me.Name = form.Name.Trim();
            me.Email = form.Email.Trim();
            me.Phone = form.Phone.Trim();
            me.City = form.City.Trim();
            me.Address = form.Address?.Trim();
            db.SaveChanges();

            ShowMessage("Hospital profile saved.");
            return RedirectToAction("Profile");
        }
    }
}

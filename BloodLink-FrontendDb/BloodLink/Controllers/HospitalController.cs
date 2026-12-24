using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    // The hospital dashboard: the first page and the hospital profile.
    // The other pages have their own controllers:
    //   HospitalRecordsController, HospitalRequestsController, HospitalAppointmentsController,
    //   HospitalDonorsController, HallBookingsController, HospitalAdsController
    public class HospitalController : HospitalBaseController
    {
        public HospitalController(BloodLinkDbContext db) : base(db) { }

        // GET: /Hospital
        public IActionResult Index()
        {
            int id = MyOrgId;
            var rows = db.BloodInventory.Where(i => i.OrganizationId == id).ToList();

            var model = new HospitalHomeViewModel { HospitalName = db.Organizations.Find(id)!.Name };
            foreach (string type in Format.BloodTypes)
            {
                var row = rows.FirstOrDefault(r => Format.Blood(r.BloodType) == type);
                model.Stock[type] = row?.Units ?? 0;   // no row = no blood of this type
            }
            return View(model);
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

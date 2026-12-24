using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace BloodLink.Controllers
{
    // All the pages of the hospital dashboard inherit from this class.
    //   [Authorize]        → only hospital staff
    //   [ActiveHospital]   → only after BloodLink approved the hospital
    //   MyOrgId            → the hospital of the signed-in user. Every query must use it,
    //                        so a hospital never sees the data of another one.
    [Authorize(Roles = "Hospital")]
    [ActiveHospital]
    public abstract class HospitalBaseController : BaseController
    {
        protected HospitalBaseController(BloodLinkDbContext db) : base(db) { }

        protected int MyOrgId => CurrentUser()?.OrganizationId ?? 0;

        protected static DateOnly Today => DateOnly.FromDateTime(DateTime.Now);

        // A message with the small "blood drops" animation (_HospitalLayout.cshtml reads it).
        protected void ShowSuccess(string text)
        {
            ShowMessage(text);
            TempData["Celebrate"] = "yes";
        }

        // This runs after every action. When the action shows a page, we add the numbers of the sidebar.
        public override void OnActionExecuted(ActionExecutedContext context)
        {
            if (context.Result is not ViewResult) return;

            int id = MyOrgId;
            var me = db.Organizations.Find(id)!;
            HospitalExchange.CloseOldRequests(db);
            ViewBag.Sidebar = new HospitalSidebar
            {
                HospitalName = me.Name,
                Records = db.DonationRecords.Count(r => r.OrganizationId == id),
                BloodRequests = HospitalExchange.Incoming(db, me).Count(r => HospitalExchange.WaitsForMe(db, r, id)),
                Appointments = db.DonationAppointments.Count(a => a.OrganizationId == id && a.Status == AppointmentStatus.Pending),
                HallsToPay = db.HallBookings.Count(b => b.RequestedById == CurrentUserId && b.Status == HallBookingStatus.Approved),
                ActiveAds = db.Advertisements.Where(a => a.OrganizationId == id).ToList().Count(a => AdRules.Status(a) == "Active")
            };
        }
    }
}

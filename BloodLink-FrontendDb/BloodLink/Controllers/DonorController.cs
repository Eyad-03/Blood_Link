using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    public class DonorController : Controller
    {
        // GET: /Donor/Search   (was donorSearch.html)
        public IActionResult Search()
        {
            return View();
        }

        // GET: /Donor/Donate   (was donate.html)
        [Authorize(Roles = "Donor")]
        public IActionResult Donate()
        {
            return View();
        }

        // GET: /Donor/Requests   (was donorRequests.html)
        [Authorize(Roles = "Donor")]
        public IActionResult Requests()
        {
            return View();
        }

        // GET: /Donor/Appointments   (was donorAppointments.html)
        [Authorize(Roles = "Donor")]
        public IActionResult Appointments()
        {
            return View();
        }

        // GET: /Donor/MyAppointments   (the visits the donor booked, with a status filter)
        [Authorize(Roles = "Donor")]
        public IActionResult MyAppointments()
        {
            return View();
        }
    }
}

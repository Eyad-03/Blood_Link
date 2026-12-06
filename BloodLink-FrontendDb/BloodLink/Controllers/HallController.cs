using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    public class HallController : Controller
    {
        // GET: /Hall/List   → "List your venue": a hall owner asks to add a hall (no sign-in needed)
        public IActionResult List()
        {
            return View();
        }

        // GET: /Hall   → booking a hall is now only inside the hospital dashboard ("Book a hall")
        public IActionResult Index()
        {
            return Redirect("/Hospital#hall-browse");
        }

        // GET: /Hall/Requests   → the hospital follows its bookings in the dashboard ("Hall bookings")
        public IActionResult Requests()
        {
            return Redirect("/Hospital#hall-bookings");
        }
    }
}

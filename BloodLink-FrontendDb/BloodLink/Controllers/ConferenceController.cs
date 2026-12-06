using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    public class ConferenceController : Controller
    {
        // GET: /Conference   → the conference supervisor dashboard
        // (The data comes from ConferencePanelController.)
        public IActionResult Index()
        {
            return View();
        }
    }
}

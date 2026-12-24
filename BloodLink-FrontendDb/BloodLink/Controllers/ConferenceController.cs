using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    [Authorize(Roles = "ConferenceSupervisor")]   // only this role may open these pages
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

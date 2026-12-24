using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    [Authorize(Roles = "Hospital")]   // only this role may open these pages
    public class HospitalController : Controller
    {
        // GET: /Hospital/Index   (was hospital.html)
        public IActionResult Index()
        {
            return View();
        }
    }
}

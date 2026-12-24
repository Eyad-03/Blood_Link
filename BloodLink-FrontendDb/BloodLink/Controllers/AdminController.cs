using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    [Authorize(Roles = "Admin")]   // only this role may open these pages
    public class AdminController : Controller
    {
        // GET: /Admin/Index   (was admin.html)
        public IActionResult Index()
        {
            return View();
        }
    }
}

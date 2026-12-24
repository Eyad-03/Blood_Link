using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BloodLink.Controllers
{
    [Authorize(Roles = "Recipient")]   // only this role may open these pages
    public class RecipientController : Controller
    {
        // GET: /Recipient/Requests   (was bloodRequests.html)
        public IActionResult Requests()
        {
            return View();
        }
    }
}

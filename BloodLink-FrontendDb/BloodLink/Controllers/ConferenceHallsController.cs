using BloodLink.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Halls": every hall with its bookings and its income.
    public class ConferenceHallsController : ConferenceBaseController
    {
        public ConferenceHallsController(BloodLinkDbContext db) : base(db) { }

        // GET: /ConferenceHalls
        public IActionResult Index()
        {
            return View(db.Halls.Include(h => h.Bookings).OrderBy(h => h.Id).ToList());
        }
    }
}

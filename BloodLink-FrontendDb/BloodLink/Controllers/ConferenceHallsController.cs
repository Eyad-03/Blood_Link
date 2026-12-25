using BloodLink.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Halls": every hall with its bookings and its income.
    public class ConferenceHallsController : ConferenceBaseController
    {
        public ConferenceHallsController(BloodLinkDbContext db) : base(db) { }

        // GET: /ConferenceHalls?page=2
        public IActionResult Index(int page = 1)
        {
            var halls = db.Halls.Include(h => h.Bookings).OrderBy(h => h.Id).ToList();
            return View(OnePage(halls, page));
        }
    }
}

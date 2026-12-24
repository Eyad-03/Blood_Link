using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    [Authorize(Roles = "Recipient")]   // only this role may open these pages
    public class RecipientController : BaseController
    {
        private const int PageSize = 4;   // requests per page

        public RecipientController(BloodLinkDbContext db) : base(db) { }

        // GET: /Recipient/Requests?status=Pending&sort=newest&search=lina&page=2&id=5
        // id = the request the user pressed. All the others are the filters.
        public IActionResult Requests(string status = "All", string sort = "newest", string? search = null, int page = 1, int? id = null)
        {
            // 1. All my requests, newest first.
            var all = db.BloodRequests
                .Include(r => r.Donor)
                .Include(r => r.Recipient)
                .Include(r => r.Hospital)
                .Where(r => r.RecipientId == CurrentUserId)
                .OrderByDescending(r => r.CreatedAt)
                .ToList()
                .Select(r => new BloodRequestItem { Request = r, Km = Format.DistanceBetween(r.Donor, r.Recipient) })
                .ToList();

            // 2. Keep only what the user asked for.
            var rows = all;
            if (status != "All") rows = rows.Where(r => r.Request.Status.ToString() == status).ToList();
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(r => Matches(r.Request, search.Trim())).ToList();
            if (sort == "oldest") rows.Reverse();

            // 3. Cut the list into pages. The page number must be between 1 and the last page.
            int totalPages = Math.Max(1, (int)Math.Ceiling(rows.Count / (double)PageSize));
            page = Math.Clamp(page, 1, totalPages);
            var pageRows = rows.Skip((page - 1) * PageSize).Take(PageSize).ToList();

            // 4. The request on the right side: the one that was pressed, or the first one of the page.
            var chosen = rows.FirstOrDefault(r => r.Request.Id == id);

            return View(new RecipientRequestsViewModel
            {
                All = all,
                Rows = pageRows,
                Selected = chosen ?? pageRows.FirstOrDefault(),
                Chosen = chosen != null,
                Status = status,
                Sort = sort,
                Search = search,
                Page = page,
                TotalRows = rows.Count,
                TotalPages = totalPages
            });
        }

        // Does the request contain the word that the user is searching for?
        private static bool Matches(BloodRequest r, string word)
        {
            string text = $"{r.Donor.FullName} {r.Id} {r.Donor.Area} {r.Donor.City} {Format.Blood(r.BloodType)}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

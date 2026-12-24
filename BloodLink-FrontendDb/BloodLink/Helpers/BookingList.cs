using BloodLink.Data;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Helpers
{
    // The list of hall bookings. The admin and the conference supervisor see the same list,
    // so the code is here once (AdminBookingsController, ConferenceBookingsController).
    public static class BookingList
    {
        // open = the booking in the window, doc = the document that is open over it
        // first = the bookings with these statuses come first in the table
        public static BookingsViewModel Load(BloodLinkDbContext db, IWebHostEnvironment env,
            HallBookingStatus? status, string? search, int? open, int? doc, params HallBookingStatus[] first)
        {
            var all = db.HallBookings.Include(b => b.Hall).Include(b => b.Documents)
                .OrderByDescending(b => b.CreatedAt).ToList();

            // The filters
            var rows = all.Where(b => status == null || b.Status == status);
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(b => Matches(b, search.Trim()));

            var selected = all.FirstOrDefault(b => b.Id == open);
            var file = selected?.Documents.FirstOrDefault(d => d.Id == doc);

            return new BookingsViewModel
            {
                All = all,
                Rows = rows.OrderByDescending(b => first.Contains(b.Status)).ToList(),
                Status = status,
                Search = search,
                Selected = selected,
                Document = file == null ? null : new DocumentViewModel
                {
                    Title = file.Label,
                    FileName = Path.GetFileName(file.FilePath),
                    From = selected!.OrganizationName,
                    Url = "/Documents/Booking/" + file.Id,
                    Exists = File.Exists(UploadStorage.FullPath(env, file.FilePath))
                }
            };
        }

        // Approved, paid and completed bookings from today on, the nearest first.
        public static List<HallBooking> Upcoming(BloodLinkDbContext db)
        {
            var today = DateOnly.FromDateTime(DateTime.Now);
            return db.HallBookings.Include(b => b.Hall)
                .Where(b => b.EventDate >= today && b.Status != HallBookingStatus.PendingApproval && b.Status != HallBookingStatus.Rejected)
                .OrderBy(b => b.EventDate).ToList();
        }

        private static bool Matches(HallBooking b, string word)
        {
            string text = $"{b.Id} {b.OrganizationName} {b.Hall.Name} {b.ContactName} {b.Hall.Governorate}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }
    }
}

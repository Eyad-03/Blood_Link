using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // The pages of the donor. Every action does the same three steps:
    //   1. read the data from the database,
    //   2. put it in a ViewModel (Models/ViewModels),
    //   3. return View(model) → the page in Views/Donor.
    [Authorize(Roles = "Donor")]
    public class DonorController : BaseController
    {
        private const int PageSize = 5;          // requests per page
        private const int WaitDays = 90;         // days of rest after a donation
        private const int BookAheadDays = 60;    // how far ahead a visit can be booked

        public DonorController(BloodLinkDbContext db) : base(db) { }

        // ===================== Find donors (everybody can open it) =====================

        // GET: /Donor/Search?type=A%2B&city=Irbid&compatible=true&available=true
        // cityEn = the English name, when the visitor typed an Arabic one (donorSearch.js fills it).
        [AllowAnonymous]
        public IActionResult Search(string? type, string? city, string? cityEn, bool compatible = true, bool available = false)
        {
            DonationRules.ReactivateDonors(db);   // donors whose 3 months are over become available

            // Distances start at the middle of my city (Irbid when we don't know it).
            var me = CurrentUser();
            string myCity = me?.City != null && Format.Cities.ContainsKey(me.City) ? me.City : "Irbid";
            var start = Format.Cities[myCity];

            // The filters
            var donors = db.Users.Where(u => u.Role == UserRole.Donor && u.Status == AccountStatus.Active);
            if (available) donors = donors.Where(u => u.IsAvailable);

            string place = string.IsNullOrWhiteSpace(cityEn) ? city ?? "" : cityEn;
            place = place.Trim().ToLower();
            if (place != "")
                donors = donors.Where(u => u.City!.ToLower().Contains(place) || u.Area!.ToLower().Contains(place));

            var list = donors.ToList();
            if (Format.ParseBlood(type) != null)
            {
                if (compatible) list = list.Where(u => u.BloodType != null && BloodRules.CanGive(Format.Blood(u.BloodType), type!)).ToList();
                else list = list.Where(u => Format.Blood(u.BloodType) == type).ToList();
            }

            var model = new DonorSearchViewModel
            {
                Type = type, City = city, Compatible = compatible, Available = available,
                MyCity = myCity, MyLat = start.Lat, MyLng = start.Lng,
                Hospitals = ActiveHospitals()
            };
            foreach (var donor in list)
            {
                // The exact point if the donor shared it, else the middle of the donor's city.
                var point = Format.PointOf(donor) ?? start;
                model.Donors.Add(new DonorItem
                {
                    Donor = donor,
                    Lat = point.Lat,
                    Lng = point.Lng,
                    Km = Format.DistanceKm(start.Lat, start.Lng, point.Lat, point.Lng),
                    Approximate = !(donor.ShareLocation && donor.Latitude != null && donor.Longitude != null)
                });
            }
            model.Donors = model.Donors.OrderBy(d => d.Approximate).ThenBy(d => d.Km).ToList();
            return View(model);
        }

        // ===================== Donate (the donor offer) =====================

        // GET: /Donor/Donate
        [HttpGet]
        public IActionResult Donate()
        {
            var me = CurrentUser()!;
            bool exact = me.ShareLocation && me.Latitude != null && me.Longitude != null;

            // Fill the form with what we already know.
            return View(new DonateViewModel
            {
                BloodType = Format.Blood(me.BloodType),
                FullName = me.FullName,
                Phone = me.Phone ?? "",
                ContactMethod = me.PreferredContactMethod ?? "phone",
                City = string.IsNullOrEmpty(me.City) ? "Irbid" : string.IsNullOrEmpty(me.Area) ? me.City : $"{me.City}, {me.Area}",
                LocationMode = exact ? "precise" : "approximate",
                Latitude = exact ? me.Latitude : null,
                Longitude = exact ? me.Longitude : null,
                AvailableAgainOn = me.AvailableAgainOn,
                StartStep = TempData["OfferSaved"] != null ? 4 : 0   // 4 = the "You're on the map" step
            });
        }

        // POST: /Donor/Donate
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Donate(DonateViewModel form)
        {
            var me = CurrentUser()!;
            bool exact = form.LocationMode == "precise";

            if (exact && (form.Latitude == null || form.Longitude == null))
                ModelState.AddModelError("Latitude", "Set your exact point first: use your current location or click the map. Or choose Approximate area.");
            if (!form.ShareConsent || !form.InfoConsent)
                ModelState.AddModelError("ShareConsent", "Please accept both confirmations.");

            if (!ModelState.IsValid)
            {
                form.AvailableAgainOn = me.AvailableAgainOn;
                form.StartStep = 3;   // the review step
                return View(form);
            }

            // "Irbid, University Street" → City = "Irbid", Area = "University Street"
            var parts = form.City.Split(',', 2, StringSplitOptions.TrimEntries);
            me.City = parts[0];
            me.Area = parts.Length > 1 && parts[1] != "Jordan" ? parts[1] : null;

            me.FullName = form.FullName.Trim();
            me.BloodType = Format.ParseBlood(form.BloodType);
            me.Phone = form.Phone.Trim();
            me.PreferredContactMethod = form.ContactMethod;
            me.IsAvailable = !DonationRules.IsResting(me);   // stays off while resting after a donation

            // Save the exact point only if the donor chose to share it.
            me.ShareLocation = exact;
            me.Latitude = exact ? form.Latitude : null;
            me.Longitude = exact ? form.Longitude : null;
            db.SaveChanges();
            await RefreshCookie(me);   // the navbar shows the new name

            TempData["OfferSaved"] = "yes";
            return RedirectToAction("Donate");
        }

        // ===================== Requests for me =====================

        // GET: /Donor/Requests?status=Pending&sort=nearest&search=ahmad&page=2&open=5
        // open = the request in the details panel. All the others are the filters.
        // The buttons (accept, decline, complete) are in RequestsController.
        public IActionResult Requests(string status = "All", string sort = "nearest", string? search = null, int page = 1, int? open = null)
        {
            DonationRules.ReactivateDonors(db);   // maybe my 3 months are over

            // 1. All my requests, newest first.
            var all = db.BloodRequests
                .Include(r => r.Recipient)
                .Include(r => r.Donor)
                .Include(r => r.Hospital)
                .Where(r => r.DonorId == CurrentUserId)
                .OrderByDescending(r => r.CreatedAt)
                .ToList()
                .Select(r => new BloodRequestItem { Request = r, Km = Format.DistanceBetween(r.Donor, r.Recipient) })
                .ToList();

            // 2. Sort them. (Enum order: Normal, High, Urgent)
            if (sort == "nearest") all = all.OrderBy(r => r.Km ?? double.MaxValue).ToList();
            if (sort == "urgent") all = all.OrderByDescending(r => r.Request.Priority).ThenBy(r => r.Km ?? double.MaxValue).ToList();
            var waiting = all.Where(r => r.Request.Status == BloodRequestStatus.Pending).ToList();
            var others = all.Where(r => r.Request.Status != BloodRequestStatus.Pending).ToList();

            // 3. Keep only what the user asked for. Requests that wait for me come first.
            var rows = waiting.Concat(others).ToList();
            if (status != "All") rows = rows.Where(r => r.Request.Status.ToString() == status).ToList();
            if (!string.IsNullOrWhiteSpace(search)) rows = rows.Where(r => Matches(r.Request, search.Trim())).ToList();

            // 4. Cut the list into pages. The page number must be between 1 and the last page.
            int totalPages = Math.Max(1, (int)Math.Ceiling(rows.Count / (double)PageSize));
            page = Math.Clamp(page, 1, totalPages);

            return View(new DonorRequestsViewModel
            {
                Donor = CurrentUser()!,
                All = all,
                Waiting = waiting,
                Rows = rows.Skip((page - 1) * PageSize).Take(PageSize).ToList(),
                Opened = all.FirstOrDefault(r => r.Request.Id == open),
                Status = status,
                Sort = sort,
                Search = search,
                Page = page,
                TotalRows = rows.Count,
                TotalPages = totalPages
            });
        }

        // ===================== Book a donation =====================

        // GET: /Donor/Appointments            the empty form
        // GET: /Donor/Appointments?place=3    the center is already chosen ("Book again")
        // GET: /Donor/Appointments?sent=12    "Request sent", after booking visit 12
        [HttpGet]
        public IActionResult Appointments(int? place, int? sent)
        {
            var me = CurrentUser()!;
            var last = db.DonationAppointments.Where(a => a.DonorId == me.Id).OrderByDescending(a => a.Id).FirstOrDefault();

            // Fill the form with what we already know, from the profile and from the last visit.
            var form = new BookingViewModel
            {
                FullName = me.FullName,
                Phone = me.Phone ?? last?.DonorPhone ?? "",
                BloodType = Format.Blood(me.BloodType ?? last?.BloodType),
                Email = last?.DonorEmail,
                Age = last?.Age,
                Weight = last?.WeightKg,
                LastDonation = last?.LastDonationDate
            };
            LoadPlaces(form);

            if (form.Places.Any(p => p.Id == place))
            {
                form.OrganizationId = place;
                form.StartStep = 1;
            }

            var visit = db.DonationAppointments.FirstOrDefault(a => a.Id == sent && a.DonorId == me.Id);
            if (visit != null)
            {
                form.OrganizationId = visit.OrganizationId;
                form.Date = visit.RequestedDate;
                form.Time = visit.RequestedTime;
                form.StartStep = 5;
            }
            return View(form);
        }

        // POST: /Donor/Appointments
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Appointments(BookingViewModel form)
        {
            CheckBooking(form);
            if (!ModelState.IsValid)
            {
                LoadPlaces(form);
                form.StartStep = 4;   // the review step, where every answer can be changed
                return View(form);
            }

            var me = CurrentUser()!;
            var notes = HealthNotes(form);
            var visit = new DonationAppointment
            {
                DonorId = me.Id,
                OrganizationId = form.OrganizationId!.Value,
                DonorName = form.FullName.Trim(),
                DonorPhone = form.Phone.Trim(),
                DonorEmail = form.Email,
                BloodType = Format.ParseBlood(form.BloodType)!.Value,
                RequestedDate = form.Date!.Value,
                RequestedTime = form.Time!.Value,
                Notes = form.Notes,
                Age = form.Age!.Value,
                WeightKg = form.Weight!.Value,
                LastDonationDate = form.LastDonation,
                FeelingWell = form.FeelingWell == true,
                TakesMedication = form.TakesMedication == true,
                MedicationDetail = form.MedicationDetail,
                TravelledAbroad = form.TravelledAbroad == true,
                TravelDetail = form.TravelDetail,
                RecentProcedure = form.RecentProcedure == true,
                EligibilityState = notes.Count > 0 ? EligibilityState.Review : EligibilityState.Ok,
                EligibilityFlags = string.Join("\n", notes),
                Status = AppointmentStatus.Pending,
                DonorNotified = true
            };
            db.DonationAppointments.Add(visit);

            // Keep the profile up to date with what the donor typed.
            if (me.BloodType == null) me.BloodType = visit.BloodType;
            if (string.IsNullOrEmpty(me.Phone)) me.Phone = visit.DonorPhone;
            db.SaveChanges();

            return RedirectToAction("Appointments", new { sent = visit.Id });
        }

        // ===================== My appointments =====================

        // GET: /Donor/MyAppointments?status=Approved&id=12
        // id = the visit on the right side. The page opens on "Awaiting approval" (Pending).
        public IActionResult MyAppointments(string? status, int? id)
        {
            var all = db.DonationAppointments
                .Include(a => a.Organization)
                .Where(a => a.DonorId == CurrentUserId)
                .OrderByDescending(a => a.CreatedAt)
                .ToList();

            // A notification opens the page with an id only: use the status of that visit.
            var chosen = all.FirstOrDefault(a => a.Id == id);
            status ??= chosen?.Status.ToString() ?? "Pending";
            var list = status == "All" ? all : all.Where(a => a.Status.ToString() == status).ToList();

            TellAboutNewAnswer(all);
            return View(new MyAppointmentsViewModel
            {
                All = all,
                List = list,
                Selected = list.Contains(chosen!) ? chosen : list.FirstOrDefault(),
                Status = status
            });
        }

        // POST: /Donor/CancelAppointment/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult CancelAppointment(int id)
        {
            var visit = db.DonationAppointments.FirstOrDefault(a => a.Id == id && a.DonorId == CurrentUserId);
            if (visit == null) return NotFound();

            if (visit.Status != AppointmentStatus.Pending && visit.Status != AppointmentStatus.Approved)
            {
                ShowMessage("This appointment can't be cancelled.");
                return RedirectToAction("MyAppointments", new { id });
            }

            if (DrawRules.HasStarted(DrawRules.OfAppointment(db, id)))   // the doctor already started
            {
                ShowMessage("The doctor already started, so this appointment can't be cancelled.");
                return RedirectToAction("MyAppointments", new { id });
            }

            string oldStatus = visit.Status.ToString();
            visit.Status = AppointmentStatus.Cancelled;
            visit.CancelledBy = "donor";
            visit.UpdatedAt = DateTime.UtcNow;
            db.SaveChanges();

            ShowMessage("Cancelled. You can find it under Cancelled.");
            return RedirectToAction("MyAppointments", new { status = oldStatus });
        }

        // GET: /Donor/CalendarFile/5   → downloads a small file that adds the visit to the phone or computer calendar.
        public IActionResult CalendarFile(int id)
        {
            var visit = db.DonationAppointments
                .Include(a => a.Organization)
                .FirstOrDefault(a => a.Id == id && a.DonorId == CurrentUserId && a.Status == AppointmentStatus.Approved);
            if (visit?.ConfirmedDate == null || visit.ConfirmedTime == null) return NotFound();

            var start = visit.ConfirmedDate.Value.ToDateTime(visit.ConfirmedTime.Value);
            string place = visit.Organization.Address ?? visit.Organization.City;
            string[] lines =
            {
                "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BloodLink//Appointments//EN",
                "BEGIN:VEVENT",
                $"UID:{visit.Id}@bloodlink",
                $"DTSTAMP:{DateTime.UtcNow:yyyyMMdd'T'HHmmss'Z'}",
                $"DTSTART:{start:yyyyMMdd'T'HHmmss}",
                $"DTEND:{start.AddMinutes(45):yyyyMMdd'T'HHmmss}",
                $"SUMMARY:Blood donation at {visit.Organization.Name}",
                "LOCATION:" + place.Replace(",", "\\,"),
                "DESCRIPTION:Bring a valid ID. Eat a meal and drink water beforehand.",
                "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Blood donation appointment", "END:VALARM",   // reminder: 2 hours before
                "END:VEVENT", "END:VCALENDAR"
            };
            var bytes = System.Text.Encoding.UTF8.GetBytes(string.Join("\r\n", lines));
            return File(bytes, "text/calendar", $"bloodlink-{visit.Id}.ics");
        }

        // ===================== Helpers =====================

        // Does the request contain the word that the user is searching for?
        private static bool Matches(BloodRequest r, string word)
        {
            string text = $"{r.Recipient.FullName} {r.Id} {r.Location} {Format.Blood(r.BloodType)} {r.Hospital?.Name}";
            return text.Contains(word, StringComparison.OrdinalIgnoreCase);
        }

        private List<Organization> ActiveHospitals()
        {
            return db.Organizations.Where(o => o.Status == OrganizationStatus.Active).OrderBy(o => o.Name).ToList();
        }

        // The part of the booking page that is not typed by the user.
        private void LoadPlaces(BookingViewModel form)
        {
            form.Places = ActiveHospitals();
            form.RestUntil = CurrentUser()!.AvailableAgainOn;
        }

        // The booking rules that [Required] can't check. Every problem is added to ModelState.
        // donorAppointments.js checks the same rules first, to answer the donor faster.
        private void CheckBooking(BookingViewModel form)
        {
            var today = DateOnly.FromDateTime(DateTime.Now);
            var restUntil = CurrentUser()!.AvailableAgainOn;
            var place = ActiveHospitals().FirstOrDefault(o => o.Id == form.OrganizationId);

            if (form.OrganizationId != null && place == null)
                ModelState.AddModelError("OrganizationId", "Please choose a hospital or donation center.");

            if (form.Date != null)
            {
                if (form.Date <= today) ModelState.AddModelError("Date", "Choose a date from tomorrow onwards.");
                else if (form.Date > today.AddDays(BookAheadDays)) ModelState.AddModelError("Date", $"Appointments can be booked up to {BookAheadDays} days ahead.");
                else if (restUntil != null && form.Date < restUntil) ModelState.AddModelError("Date", $"You can donate again from {Format.ShortDay(restUntil.Value)}.");
                else if (form.Date.Value.DayOfWeek == DayOfWeek.Friday) ModelState.AddModelError("Date", "Centers are closed on Fridays. Please pick another day.");
            }
            if (form.Time != null && place != null && (form.Time < place.OpenTime || form.Time > place.CloseTime))
                ModelState.AddModelError("Time", "Please choose a time.");

            if (form.Age < 18) ModelState.AddModelError("Age", "Donors must be at least 18 years old.");
            if (form.Age > 65) ModelState.AddModelError("Age", "First-time donation is not allowed after 65. Please ask the center.");
            if (form.Weight < 50) ModelState.AddModelError("Weight", "Donors must weigh at least 50 kg.");
            if (form.BloodType != "" && Format.ParseBlood(form.BloodType) == null) ModelState.AddModelError("BloodType", "Please select your blood type.");

            if (form.LastDonation > today)
                ModelState.AddModelError("LastDonation", "Your last donation date can't be in the future.");
            else if (form.LastDonation != null && form.Date < form.LastDonation.Value.AddDays(WaitDays))
                ModelState.AddModelError("LastDonation", $"Choose a date on or after {Format.ShortDay(form.LastDonation.Value.AddDays(WaitDays))}.");

            if (!form.Consent) ModelState.AddModelError("Consent", "Please confirm that your answers are true.");
        }

        // Answers that the hospital should look at before it approves the visit.
        private static List<string> HealthNotes(BookingViewModel form)
        {
            var notes = new List<string>();
            string medicine = string.IsNullOrWhiteSpace(form.MedicationDetail) ? "" : ": " + form.MedicationDetail.Trim();
            string trip = string.IsNullOrWhiteSpace(form.TravelDetail) ? "" : ": " + form.TravelDetail.Trim();

            if (form.FeelingWell == false) notes.Add("Not feeling well today");
            if (form.TakesMedication == true) notes.Add("Takes medication" + medicine);
            if (form.TravelledAbroad == true) notes.Add("Travelled abroad in the last 3 months" + trip);
            if (form.RecentProcedure == true) notes.Add("Tattoo, piercing, surgery or dental work in the last 6 months");
            return notes;
        }

        // Tells the donor once about an answer of the hospital that he has not seen yet.
        private void TellAboutNewAnswer(List<DonationAppointment> all)
        {
            var fresh = all.Where(a => !a.DonorNotified).ToList();
            if (fresh.Count == 0) return;

            var first = fresh[0];
            string place = first.Organization.Name;
            string text = "";
            if (first.Status == AppointmentStatus.Approved) text = $"{place} confirmed your appointment. You can find it under Confirmed.";
            if (first.Status == AppointmentStatus.Declined) text = $"{place} couldn't accept your request. You can find the reason under Declined.";
            if (first.Status == AppointmentStatus.Cancelled && first.CancelledBy == "hospital") text = $"{place} cancelled your appointment.";
            if (first.Status == AppointmentStatus.Completed) text = "Thank you! Your donation was marked as completed.";
            if (text != "" && TempData.Peek("Message") == null) ShowMessage(text);

            foreach (var visit in fresh) visit.DonorNotified = true;
            db.SaveChanges();
        }
    }
}

using System.Text.Json;
using BloodLink.Data;
using BloodLink.Models.Entities;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Helpers
{
    // The "tools" of the data assistant (the chat button inside the Hospital and Admin dashboards).
    //
    // How it works:
    //   1. The AI model reads the question and chooses a tool, e.g. "blood_stock".
    //   2. THIS class runs the tool: a normal database query written in C#.
    //   3. The numbers go back to the model, which writes the answer in words.
    //      The browser also gets a table / bar chart ("blocks") so the user can see and download the data.
    // So the numbers always come from the database. The model never invents them.
    //
    // SECURITY: the hospital id and the role come from the logged-in user (the JWT), NEVER from the model.
    // A hospital tool can only read its own hospital. Admin tools exist only for the Admin role.
    public class AssistantTools
    {
        private readonly BloodLinkDbContext db;
        private readonly bool isAdmin;
        private readonly int orgId;   // the hospital of the signed-in user (0 for the admin)

        public AssistantTools(BloodLinkDbContext db, bool isAdmin, int orgId)
        {
            this.db = db;
            this.isAdmin = isAdmin;
            this.orgId = orgId;
        }

        // What a tool gives back: Data → for the model, Blocks → tables/charts for the browser.
        public class Output
        {
            public object Data { get; set; } = new { };
            public List<object> Blocks { get; set; } = new();
            public ProposedAction? Action { get; set; }   // set only by the "prepare an action" tools
            // Set when the action could NOT be prepared and the user must answer (which appointment? what reason?).
            // The server shows this text itself (English / Arabic), so the model cannot say something wrong like "press Confirm".
            public string? NeedsUser { get; set; }
            public string? NeedsUserAr { get; set; }
        }

        // An action the model PREPARED. It is NOT done yet: the user must press "Confirm" in the chat.
        // The controller signs it (token, valid 10 minutes) and AssistantTools.Execute() runs it after the confirm.
        public class ProposedAction
        {
            public string Kind { get; set; } = "";       // approve | decline
            public int AppointmentId { get; set; }
            public string Date { get; set; } = "";       // yyyy-MM-dd (approve)
            public string Time { get; set; } = "";       // HH:mm (approve)
            public string Reason { get; set; } = "";     // (decline)
            public string Title { get; set; } = "";      // shown on the confirm card
            public List<string> Lines { get; set; } = new();
        }

        // ------------------------------------------------------------------
        // The list of tools sent to the model (only the tools this role may use)
        // ------------------------------------------------------------------
        private record Def(string Name, string Description, bool AdminOnly, Dictionary<string, object> Properties);

        private static Dictionary<string, object> P(string type, string description, string[]? options = null)
        {
            var d = new Dictionary<string, object> { ["type"] = type, ["description"] = description };
            if (options != null) d["enum"] = options;
            return d;
        }

        private static readonly Dictionary<string, object> DaysProp = new() { ["days"] = P("integer", "How many days back to look (default 30, max 365).") };
        private static readonly string[] Groups = { "blood_type", "day" };

        private static readonly List<Def> All = new()
        {
            // ----- hospital tools -----
            new("blood_stock", "Current blood stock of this hospital for every blood type, with low-stock status.", false, new()),
            new("stock_report", "Stock report: current units per blood type + units received from donations in the period + open requests.", false, new() { ["days"] = DaysProp["days"] }),
            new("appointments", "List donation appointments of this hospital.", false, new() { ["filter"] = P("string", "today = confirmed for today, upcoming = confirmed from today on, pending = waiting for the hospital's decision, completed, all", new[] { "today", "upcoming", "pending", "completed", "all" }), ["days"] = DaysProp["days"] }),
            new("appointments_report", "Appointment statistics: how many finished, cancelled, declined, with the most common decline reasons.", false, new() { ["days"] = DaysProp["days"] }),
            new("blood_requests", "Blood requests sent to donors for this hospital: counts per status and the open ones.", false, new() { ["days"] = DaysProp["days"] }),
            new("request_fulfillment", "Percentage of blood requests completed and the average time until they were completed.", false, new() { ["days"] = DaysProp["days"] }),
            new("donations_report", "Donation records of this hospital: units per blood type or per day, and who donated.", false, new() { ["days"] = DaysProp["days"], ["group_by"] = P("string", "blood_type or day", Groups) }),
            new("find_donors", "Find available donors near this hospital (nearest first). No phone or email is returned.", false, new() { ["blood_type"] = P("string", "Blood type such as O-, A+, AB+. Empty = any."), ["city"] = P("string", "City name, optional"), ["limit"] = P("integer", "How many donors (default 10, max 30)") }),
            new("hall_bookings", "Hall bookings made by this hospital's staff, with status and money paid.", false, new() { ["days"] = DaysProp["days"] }),
            new("ads_performance", "Advertisements of this hospital: views, plan, status and money paid.", false, new()),
            new("approve_appointment", "PREPARE the approval of one PENDING donation appointment. Nothing changes until the user presses Confirm. Find it by appointment_id, or by donor_name and/or requested_time. By default the donor's requested date and time are confirmed.", false, new() { ["appointment_id"] = P("integer", "Appointment id, if known"), ["donor_name"] = P("string", "Part of the donor name (Latin letters as stored, e.g. Ahmad)"), ["requested_time"] = P("string", "The time the donor asked for, HH:mm, e.g. 10:00"), ["new_date"] = P("string", "Only if the user wants another date: yyyy-MM-dd"), ["new_time"] = P("string", "Only if the user wants another time: HH:mm") }),
            new("decline_appointment", "PREPARE the decline of one PENDING donation appointment. Nothing changes until the user presses Confirm. A short reason for the donor is required: ask the user if they did not give one.", false, new() { ["appointment_id"] = P("integer", "Appointment id, if known"), ["donor_name"] = P("string", "Part of the donor name (Latin letters as stored)"), ["requested_time"] = P("string", "The time the donor asked for, HH:mm"), ["reason"] = P("string", "Short reason shown to the donor (at least 3 characters)") }),

            // ----- admin tools -----
            new("site_stats", "Whole-site statistics: users by role, institutions by status, available donors and new sign-ups.", true, new() { ["days"] = DaysProp["days"] }),
            new("pending_items", "Everything waiting for the admin: institutions, venue requests, hall bookings and reports.", true, new()),
            new("payments_summary", "Money summary: hall booking payments, BloodLink 30% fee, halls' 70% share, unsettled shares, ad revenue.", true, new() { ["days"] = DaysProp["days"] }),
            new("revenue_by_hall", "Revenue per hall (paid bookings only).", true, new() { ["days"] = DaysProp["days"] }),
            new("activity_log", "Recent admin actions (who changed what).", true, new() { ["hours"] = P("integer", "How many hours back (default 24, max 720).") }),
            new("top_hospitals", "Most active hospitals by verified donations.", true, new() { ["days"] = DaysProp["days"] }),
            new("blood_demand", "Which blood types or cities are requested the most, and how many available donors exist (supply vs demand gap).", true, new() { ["days"] = DaysProp["days"], ["group_by"] = P("string", "blood_type or city", new[] { "blood_type", "city" }) }),
            new("quality_report", "Quality: rejected/declined items with reasons and the average review time.", true, new() { ["days"] = DaysProp["days"] }),
            new("suspicious_activity", "Possible problems: phone numbers used by several accounts and users who sent many requests.", true, new()),
            new("monthly_report", "This month compared with last month: new users, donations, requests, revenue.", true, new()),
            new("venue_review", "Facts about one venue request to help decide: the request, its documents and the owner's history. If the user gave the venue name, call this directly with name (do NOT call pending_items first).", true, new() { ["id"] = P("integer", "Venue request id (number)"), ["name"] = P("string", "Venue name if the id is not known") }),
        };

        // The tool list in the format Ollama expects.
        // The admin gets the admin tools, a hospital gets the hospital tools.
        public List<object> Definitions()
        {
            return All.Where(t => t.AdminOnly == isAdmin).Select(t => (object)new
            {
                type = "function",
                function = new
                {
                    name = t.Name,
                    description = t.Description,
                    parameters = new { type = "object", properties = t.Properties }
                }
            }).ToList();
        }

        // ------------------------------------------------------------------
        // Run one tool
        // ------------------------------------------------------------------
        public Output Run(string name, JsonElement args)
        {
            var def = All.FirstOrDefault(t => t.Name == name);
            // The role is checked AGAIN here: a hospital can never run an admin tool, even if the model asks for it.
            if (def == null || (def.AdminOnly && !isAdmin))
                return new Output { Data = new { error = "Unknown tool: " + name } };
            // Hospital tools need a hospital. The admin has none, so the admin does not use them.
            if (!def.AdminOnly && orgId == 0)
                return new Output { Data = new { error = "This tool is only for hospital accounts." } };

            return name switch
            {
                "blood_stock" => BloodStock(),
                "stock_report" => StockReport(Days(args)),
                "appointments" => Appointments(Str(args, "filter"), Days(args)),
                "appointments_report" => AppointmentsReport(Days(args)),
                "blood_requests" => BloodRequests(Days(args)),
                "request_fulfillment" => RequestFulfillment(Days(args)),
                "donations_report" => DonationsReport(Days(args), Str(args, "group_by")),
                "find_donors" => FindDonors(Str(args, "blood_type"), Str(args, "city"), Int(args, "limit", 10, 1, 30)),
                "hall_bookings" => HallBookings(Days(args)),
                "ads_performance" => AdsPerformance(),
                "approve_appointment" => PrepareAppointmentAction("approve", args),
                "decline_appointment" => PrepareAppointmentAction("decline", args),

                "site_stats" => SiteStats(Days(args)),
                "pending_items" => PendingItems(),
                "payments_summary" => PaymentsSummary(Days(args)),
                "revenue_by_hall" => RevenueByHall(Days(args)),
                "activity_log" => ActivityLog(Int(args, "hours", 24, 1, 720)),
                "top_hospitals" => TopHospitals(Days(args)),
                "blood_demand" => BloodDemand(Days(args), Str(args, "group_by")),
                "quality_report" => QualityReport(Days(args)),
                "suspicious_activity" => SuspiciousActivity(),
                "monthly_report" => MonthlyReport(),
                "venue_review" => VenueReview(Int(args, "id", 0, 0, int.MaxValue), Str(args, "name")),
                _ => new Output { Data = new { error = "Unknown tool: " + name } }
            };
        }

        // ------------------------------------------------------------------
        // Small helpers
        // ------------------------------------------------------------------
        private static DateOnly Today => DateOnly.FromDateTime(DateTime.Now);

        // The model may send a number as 30 or as "30". Both work.
        private static int Int(JsonElement args, string key, int fallback, int min, int max)
        {
            int value = fallback;
            if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty(key, out var p))
            {
                if (p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out int n)) value = n;
                else if (p.ValueKind == JsonValueKind.String && int.TryParse(p.GetString(), out int s)) value = s;
            }
            return Math.Clamp(value, min, max);
        }

        private static int Days(JsonElement args) => Int(args, "days", 30, 1, 365);

        private static string Str(JsonElement args, string key)
        {
            if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty(key, out var p) && p.ValueKind == JsonValueKind.String)
                return (p.GetString() ?? "").Trim();
            return "";
        }

        private static DateTime SinceUtc(int days) => DateTime.UtcNow.AddDays(-days);
        private static DateOnly SinceDate(int days) => Today.AddDays(-days);
        private static string Money(decimal v) => v.ToString("0.##") + " JOD";
        private static string Pct(int part, int total) => total == 0 ? "0%" : Math.Round(part * 100.0 / total) + "%";

        private static readonly string[] BloodOrder = { "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-" };

        // A table for the browser: columns + rows of text.
        private static object Table(string title, string[] columns, IEnumerable<object?[]> rows)
        {
            return new
            {
                type = "table",
                title,
                columns,
                rows = rows.Select(r => r.Select(x => x?.ToString() ?? "").ToArray()).ToList()
            };
        }

        // A bar chart for the browser.
        private static object Bars(string title, IEnumerable<(string Label, double Value)> items, string unit = "")
        {
            return new
            {
                type = "bars",
                title,
                unit,
                items = items.Select(i => new { label = i.Label, value = i.Value }).ToList()
            };
        }

        private static string StockState(int units) => units == 0 ? "Out of stock" : units < 8 ? "Critical" : units < 15 ? "Low" : "OK";

        // ==================================================================
        // HOSPITAL TOOLS (every query is limited to orgId = my hospital)
        // ==================================================================

        // "How many O- units do I have? Which type is running out?"
        private Output BloodStock()
        {
            var rows = db.BloodInventory.Where(i => i.OrganizationId == orgId).ToList();
            var stock = BloodOrder.Select(t => new { type = t, units = rows.Where(r => Format.Blood(r.BloodType) == t).Sum(r => r.Units) }).ToList();
            var low = stock.Where(s => s.units < 15).Select(s => s.type + " (" + s.units + ")").ToList();
            return new Output
            {
                Data = new { note = "Minimum target is 15 units per type. Under 8 = critical.", stock = stock.Select(s => new { s.type, s.units, state = StockState(s.units) }), runningLow = low, total = stock.Sum(s => s.units) },
                Blocks = new List<object>
                {
                    Bars("Blood stock (units)", stock.Select(s => (s.type, (double)s.units)), "units"),
                    Table("Blood stock", new[] { "Blood type", "Units", "Status" }, stock.Select(s => new object?[] { s.type, s.units, StockState(s.units) }))
                }
            };
        }

        // Stock report: stock now + donations received + open requests.
        private Output StockReport(int days)
        {
            var since = SinceDate(days);
            var stock = db.BloodInventory.Where(i => i.OrganizationId == orgId).ToList();
            var donations = db.DonationRecords.Where(r => r.OrganizationId == orgId && r.DonationDate >= since).ToList();
            var open = db.BloodRequests.Where(r => r.HospitalId == orgId && (r.Status == BloodRequestStatus.Pending || r.Status == BloodRequestStatus.Accepted)).ToList();

            var rows = BloodOrder.Select(t => new
            {
                type = t,
                stockNow = stock.Where(s => Format.Blood(s.BloodType) == t).Sum(s => s.Units),
                received = donations.Where(d => Format.Blood(d.BloodType) == t).Sum(d => d.Units),
                openRequests = open.Count(o => Format.Blood(o.BloodType) == t)
            }).ToList();

            return new Output
            {
                Data = new { periodDays = days, rows, note = "The system records units received (donations). It does not record units used." },
                Blocks = new List<object> { Table($"Stock report — last {days} days", new[] { "Blood type", "Stock now", "Received", "Open requests" }, rows.Select(r => new object?[] { r.type, r.stockNow, r.received, r.openRequests })) }
            };
        }

        // Appointments of the hospital.
        private Output Appointments(string filter, int days)
        {
            var today = Today;
            var q = db.DonationAppointments.Where(a => a.OrganizationId == orgId);
            filter = string.IsNullOrEmpty(filter) ? "upcoming" : filter;

            if (filter == "today") q = q.Where(a => a.Status == AppointmentStatus.Approved && a.ConfirmedDate == today);
            else if (filter == "upcoming") q = q.Where(a => a.Status == AppointmentStatus.Approved && a.ConfirmedDate >= today);
            else if (filter == "pending") q = q.Where(a => a.Status == AppointmentStatus.Pending);
            else if (filter == "completed") { var since = SinceUtc(days); q = q.Where(a => a.Status == AppointmentStatus.Completed && a.UpdatedAt >= since); }
            else { var since = SinceUtc(days); q = q.Where(a => a.CreatedAt >= since); }

            var list = q.OrderBy(a => a.ConfirmedDate ?? a.RequestedDate).ThenBy(a => a.ConfirmedTime ?? a.RequestedTime).Take(50).ToList();
            var rows = list.Select(a => new
            {
                id = a.Id,
                donor = a.DonorName,
                bloodType = Format.Blood(a.BloodType),
                date = Format.Date(a.ConfirmedDate ?? a.RequestedDate),
                time = Format.Time(a.ConfirmedTime ?? a.RequestedTime),
                status = a.Status.ToString(),
                eligibility = a.EligibilityState.ToString()
            }).ToList();

            return new Output
            {
                Data = new { filter, count = rows.Count, appointments = rows.Take(20), note = rows.Count > 20 ? "Only the first 20 are listed here; the table shows all (max 50)." : "" },
                Blocks = new List<object> { Table($"Appointments — {filter}", new[] { "Donor", "Blood", "Date", "Time", "Status", "Eligibility" }, rows.Select(r => new object?[] { r.donor, r.bloodType, r.date, r.time, r.status, r.eligibility })) }
            };
        }

        // ------------------------------------------------------------------
        // ACTIONS (hospital): approve / decline an appointment.
        // Step 1 (here): the model only PREPARES it. Nothing is changed.
        // Step 2: the user presses "Confirm" → AssistantController.Confirm() → Execute() below.
        // ------------------------------------------------------------------
        private static Output Fail(string message, string en, string ar) => new Output { Data = new { error = message }, NeedsUser = en, NeedsUserAr = ar };

        private Output PrepareAppointmentAction(string kind, JsonElement args)
        {
            // 1. Find the ONE pending appointment of this hospital.
            var pending = db.DonationAppointments.Where(a => a.OrganizationId == orgId && a.Status == AppointmentStatus.Pending).ToList();
            int id = Int(args, "appointment_id", 0, 0, int.MaxValue);
            string name = Str(args, "donor_name");
            var wantedTime = Format.ParseTime(Str(args, "requested_time"));

            var found = pending.AsEnumerable();
            if (id > 0) found = found.Where(a => a.Id == id);
            else
            {
                if (name != "")
                {
                    // every word the user wrote must be in the donor name ("khalil lina" finds "Lina Khalil")
                    var words = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    found = found.Where(a => words.All(w => a.DonorName.Contains(w, StringComparison.OrdinalIgnoreCase)));
                }
                if (wantedTime != null) found = found.Where(a => a.RequestedTime == wantedTime);
            }
            var matches = found.ToList();

            if (matches.Count != 1)
            {
                // Zero or several: show the candidates, so the user can choose (the model must ask, never guess).
                var show = (matches.Count > 0 ? matches : pending.Where(a => wantedTime == null || a.RequestedTime == wantedTime).ToList()).Take(10).ToList();
                var list = show.Select(a => new { id = a.Id, donor = a.DonorName, bloodType = Format.Blood(a.BloodType), date = Format.Date(a.RequestedDate), time = Format.Time(a.RequestedTime) }).ToList();
                string why = matches.Count == 0 ? "No pending appointment matches." : "Several pending appointments match.";
                string en = pending.Count == 0 ? "There are no pending appointments right now."
                    : (matches.Count == 0 ? "I couldn't find a pending appointment for that name." : "Several pending appointments match.") + " Choose one from the table and tell me its Id, for example: " + (kind == "approve" ? "approve appointment " : "decline appointment ") + (show.Count > 0 ? show[0].Id : 1) + ".";
                string ar = pending.Count == 0 ? "ما في مواعيد معلّقة هلأ."
                    : (matches.Count == 0 ? "ما لقيت موعد معلّق بهالاسم." : "في أكثر من موعد معلّق بهالوصف.") + " اختار موعد من الجدول وقلّي رقمه (Id)، مثلاً: " + (kind == "approve" ? "وافق على الموعد رقم " : "ارفض الموعد رقم ") + (show.Count > 0 ? show[0].Id : 1) + ".";
                return new Output
                {
                    NeedsUser = en,
                    NeedsUserAr = ar,
                    Data = new { error = why + " Nothing was prepared. Ask the user which one (use the id).", candidates = list },
                    Blocks = list.Count == 0 ? new List<object>() : new List<object> { Table("Pending appointments", new[] { "Id", "Donor", "Blood", "Date", "Time" }, list.Select(r => new object?[] { r.id, r.donor, r.bloodType, r.date, r.time })) }
                };
            }
            var a = matches[0];

            // 2. Check the same rules as the hospital page.
            var act = new ProposedAction { AppointmentId = a.Id, Kind = kind };
            act.Lines.Add($"Donor: {a.DonorName} ({Format.Blood(a.BloodType)})");
            act.Lines.Add($"Eligibility: {a.EligibilityState}");

            if (kind == "approve")
            {
                var date = Format.ParseDate(Str(args, "new_date")) ?? a.RequestedDate;
                var time = Format.ParseTime(Str(args, "new_time")) ?? a.RequestedTime;
                if (date < Today) return Fail("The date can't be in the past.",
                    "That date is in the past. Please tell me another date for this appointment.", "هاد التاريخ بالماضي. قلّي تاريخ ثاني لهالموعد.");
                if (date.DayOfWeek == DayOfWeek.Friday) return Fail("Fridays are closed.",
                    "The hospital is closed on Fridays. Please tell me another day.", "المستشفى مسكّر يوم الجمعة. قلّي يوم ثاني.");
                act.Date = date.ToString("yyyy-MM-dd");
                act.Time = time.ToString("HH:mm");
                act.Title = "Approve this appointment?";
                act.Lines.Add($"Confirmed for: {Format.Date(date)} at {Format.Time(time)}");
            }
            else
            {
                string reason = Str(args, "reason");
                if (reason.Length < 3) return Fail("A reason for the donor is required (at least 3 characters). Nothing was prepared.",
                    "Please give me a short reason for the donor (at least 3 characters), for example: decline appointment " + a.Id + ", reason: please come after 2 weeks.",
                    "اكتبلي سبب قصير للمتبرع (3 أحرف على الأقل)، مثلاً: ارفض الموعد رقم " + a.Id + " لأنه لازم يستنى أسبوعين.");
                act.Reason = reason.Length > 300 ? reason.Substring(0, 300) : reason;
                act.Title = "Decline this appointment?";
                act.Lines.Add($"Requested: {Format.Date(a.RequestedDate)} at {Format.Time(a.RequestedTime)}");
                act.Lines.Add($"Reason shown to the donor: {act.Reason}");
            }

            return new Output
            {
                Data = new { status = "WAITING_FOR_USER_CONFIRMATION", message = "NOT DONE YET. Nothing has changed. A confirm card is shown to the user. Tell the user to press Confirm to finish. Do not say it is done.", appointmentId = a.Id, donor = a.DonorName },
                Action = act
            };
        }

        // Step 2: runs ONLY after the user pressed Confirm. Everything is checked again.
        public (bool Ok, string Message) Execute(ProposedAction act)
        {
            if (isAdmin || orgId == 0) return (false, "Only hospital accounts can do this.");
            var a = db.DonationAppointments.FirstOrDefault(x => x.Id == act.AppointmentId && x.OrganizationId == orgId);   // only MY hospital
            if (a == null) return (false, "Appointment not found.");
            if (a.Status != AppointmentStatus.Pending) return (false, $"This appointment was already decided (status: {a.Status}). Nothing changed.");

            if (act.Kind == "approve")
            {
                var date = Format.ParseDate(act.Date);
                var time = Format.ParseTime(act.Time);
                if (date == null || time == null) return (false, "Please choose a date and time.");
                if (date < Today) return (false, "The date can't be in the past.");
                if (date.Value.DayOfWeek == DayOfWeek.Friday) return (false, "Fridays are closed.");
                a.Status = AppointmentStatus.Approved;
                a.ConfirmedDate = date;
                a.ConfirmedTime = time;
                a.DeclineReason = null;
            }
            else if (act.Kind == "decline")
            {
                if (string.IsNullOrWhiteSpace(act.Reason) || act.Reason.Trim().Length < 3) return (false, "A reason is required.");
                a.Status = AppointmentStatus.Declined;
                a.DeclineReason = act.Reason.Trim();
            }
            else return (false, "Unknown action.");

            a.DonorNotified = false;   // the donor sees the news next time he opens his page (same as the hospital page)
            a.UpdatedAt = DateTime.UtcNow;
            db.SaveChanges();
            return (true, act.Kind == "approve"
                ? $"Done: the appointment of {a.DonorName} is confirmed for {Format.Date(a.ConfirmedDate)} at {Format.Time(a.ConfirmedTime)}."
                : $"Done: the appointment of {a.DonorName} was declined. The donor will see the reason.");
        }

        // Appointment report: statuses + decline reasons.
        private Output AppointmentsReport(int days)
        {
            var since = SinceUtc(days);
            var list = db.DonationAppointments.Where(a => a.OrganizationId == orgId && a.CreatedAt >= since).ToList();
            var byStatus = Enum.GetValues<AppointmentStatus>().Select(s => new { status = s.ToString(), count = list.Count(a => a.Status == s) }).ToList();
            var reasons = list.Where(a => !string.IsNullOrWhiteSpace(a.DeclineReason))
                .GroupBy(a => a.DeclineReason!.Trim()).Select(g => new { reason = g.Key, count = g.Count() })
                .OrderByDescending(g => g.count).Take(5).ToList();
            int cancelledByDonor = list.Count(a => a.Status == AppointmentStatus.Cancelled && a.CancelledBy == "donor");

            return new Output
            {
                Data = new { periodDays = days, total = list.Count, byStatus, cancelledByDonor, topReasons = reasons },
                Blocks = new List<object>
                {
                    Bars($"Appointments by status — last {days} days", byStatus.Select(s => (s.status, (double)s.count))),
                    Table("Decline / cancel reasons", new[] { "Reason", "Count" }, reasons.Select(r => new object?[] { r.reason, r.count }))
                }
            };
        }

        // Blood requests of this hospital.
        private Output BloodRequests(int days)
        {
            var since = SinceUtc(days);
            var list = db.BloodRequests.Include(r => r.Donor).Where(r => r.HospitalId == orgId && r.CreatedAt >= since).ToList();
            var byStatus = Enum.GetValues<BloodRequestStatus>().Select(s => new { status = s.ToString(), count = list.Count(r => r.Status == s) }).ToList();
            var open = list.Where(r => r.Status == BloodRequestStatus.Pending || r.Status == BloodRequestStatus.Accepted)
                .OrderByDescending(r => r.Priority).ThenBy(r => r.CreatedAt).Take(30).ToList();

            return new Output
            {
                Data = new { periodDays = days, total = list.Count, byStatus, openCount = open.Count, urgentOpen = open.Count(r => r.Priority == RequestPriority.Urgent) },
                Blocks = new List<object>
                {
                    Bars($"Requests by status — last {days} days", byStatus.Select(s => (s.status, (double)s.count))),
                    Table("Open requests", new[] { "Blood", "Units", "Priority", "Status", "Donor", "Created" }, open.Select(r => new object?[] { Format.Blood(r.BloodType), r.Units, r.Priority, r.Status, r.Donor.FullName, r.CreatedAt.ToLocalTime().ToString("yyyy-MM-dd") }))
                }
            };
        }

        // How many requests were completed and how fast.
        private Output RequestFulfillment(int days)
        {
            var since = SinceUtc(days);
            var list = db.BloodRequests.Where(r => r.HospitalId == orgId && r.CreatedAt >= since).ToList();
            var done = list.Where(r => r.Status == BloodRequestStatus.Completed).ToList();
            var times = done.Where(r => r.CompletedAt != null).Select(r => (r.CompletedAt!.Value - r.CreatedAt).TotalHours).ToList();
            double avg = times.Count == 0 ? 0 : Math.Round(times.Average(), 1);
            return new Output
            {
                Data = new { periodDays = days, total = list.Count, completed = done.Count, completedPercent = Pct(done.Count, list.Count), averageHoursToComplete = avg },
                Blocks = new List<object> { Table($"Request fulfillment — last {days} days", new[] { "Total", "Completed", "Rate", "Avg hours to complete" }, new[] { new object?[] { list.Count, done.Count, Pct(done.Count, list.Count), avg } }) }
            };
        }

        // Donations received at this hospital.
        private Output DonationsReport(int days, string groupBy)
        {
            var since = SinceDate(days);
            var list = db.DonationRecords.Where(r => r.OrganizationId == orgId && r.DonationDate >= since).OrderByDescending(r => r.DonationDate).ToList();

            List<(string Label, double Value)> groups;
            if (groupBy == "day") groups = list.GroupBy(r => Format.Date(r.DonationDate)).OrderBy(g => g.Key).Select(g => (g.Key, (double)g.Sum(r => r.Units))).ToList();
            else groups = BloodOrder.Select(t => (t, (double)list.Where(r => Format.Blood(r.BloodType) == t).Sum(r => r.Units))).Where(g => g.Item2 > 0).ToList();

            var donors = list.Take(30).Select(r => new object?[] { r.DonorName, Format.Blood(r.BloodType), r.Units, Format.Date(r.DonationDate), r.Status }).ToList();
            return new Output
            {
                Data = new { periodDays = days, totalDonations = list.Count, totalUnits = list.Sum(r => r.Units), groupedBy = groupBy == "day" ? "day" : "blood_type", groups = groups.Select(g => new { g.Label, units = g.Value }), recentDonors = list.Take(10).Select(r => r.DonorName) },
                Blocks = new List<object> { Bars($"Donated units by {(groupBy == "day" ? "day" : "blood type")} — last {days} days", groups, "units"), Table("Who donated (latest 30)", new[] { "Donor", "Blood", "Units", "Date", "Status" }, donors) }
            };
        }

        // Nearest available donors. No phone/email is returned (privacy).
        private Output FindDonors(string bloodType, string city, int limit)
        {
            var org = db.Organizations.Find(orgId);
            var q = db.Users.Where(u => u.Role == UserRole.Donor && u.Status == AccountStatus.Active && u.IsAvailable);
            var type = Format.ParseBlood(bloodType);
            if (type != null) q = q.Where(u => u.BloodType == type);
            if (!string.IsNullOrEmpty(city)) q = q.Where(u => u.City == city);
            var donors = q.ToList();

            // distance from the hospital's city to the donor (exact point if the donor shares it)
            (double Lat, double Lng)? from = org != null && Format.Cities.ContainsKey(org.City) ? Format.Cities[org.City] : null;
            var rows = donors.Select(d =>
            {
                var p = Format.PointOf(d);
                double? km = from != null && p != null ? Format.DistanceKm(from.Value.Lat, from.Value.Lng, p.Value.Lat, p.Value.Lng) : null;
                return new { name = d.FullName, bloodType = Format.Blood(d.BloodType), city = d.City ?? "", distanceKm = km };
            }).OrderBy(d => d.distanceKm ?? 9999).Take(limit).ToList();

            return new Output
            {
                Data = new { availableFound = donors.Count, shown = rows.Count, donors = rows, note = "Contact details are not shared by the assistant. Use the Donors page to contact donors." },
                Blocks = new List<object> { Table("Nearest available donors", new[] { "Name", "Blood", "City", "Distance (km)" }, rows.Select(r => new object?[] { r.name, r.bloodType, r.city, r.distanceKm?.ToString() ?? "—" })) }
            };
        }

        // Hall bookings of this hospital's staff.
        private Output HallBookings(int days)
        {
            var since = SinceUtc(days);
            var list = db.HallBookings.Include(b => b.Hall)
                .Where(b => b.RequestedBy != null && b.RequestedBy.OrganizationId == orgId && b.CreatedAt >= since)
                .OrderByDescending(b => b.CreatedAt).ToList();
            var paid = list.Where(b => b.Status == HallBookingStatus.Paid || b.Status == HallBookingStatus.Completed).ToList();
            return new Output
            {
                Data = new { periodDays = days, bookings = list.Count, paidBookings = paid.Count, totalPaid = Money(paid.Sum(b => b.Price)), waitingApproval = list.Count(b => b.Status == HallBookingStatus.PendingApproval), approvedWaitingPayment = list.Count(b => b.Status == HallBookingStatus.Approved) },
                Blocks = new List<object> { Table("Hall bookings", new[] { "Hall", "Event", "Date", "Status", "Price (JOD)" }, list.Take(30).Select(b => new object?[] { b.Hall.Name, b.EventType, Format.Date(b.EventDate), b.Status, b.Price.ToString("0.##") })) }
            };
        }

        // Ads of this hospital.
        private Output AdsPerformance()
        {
            var ads = db.Advertisements.Where(a => a.OrganizationId == orgId && !a.AwaitingPayment).OrderByDescending(a => a.CreatedAt).ToList();
            return new Output
            {
                Data = new { ads = ads.Count, totalViews = ads.Sum(a => a.Views), totalPaid = Money(ads.Sum(a => a.TotalPaid)), active = ads.Count(a => !a.IsCancelled && a.EndDate >= Today) },
                Blocks = new List<object>
                {
                    Bars("Ad views", ads.Take(10).Select(a => (a.Title, (double)a.Views)), "views"),
                    Table("My ads", new[] { "Title", "Plan", "Views", "From", "To", "Paid (JOD)", "State" }, ads.Select(a => new object?[] { a.Title, a.Plan, a.Views, Format.Date(a.StartDate), Format.Date(a.EndDate), a.TotalPaid.ToString("0.##"), a.IsCancelled ? "Stopped" : a.EndDate < Today ? "Ended" : "Running" }))
                }
            };
        }

        // ==================================================================
        // ADMIN TOOLS (only built for the Admin role)
        // ==================================================================

        private Output SiteStats(int days)
        {
            var since = SinceUtc(days);
            var users = db.Users.ToList();
            var byRole = Enum.GetValues<UserRole>().Select(r => new { role = r.ToString(), count = users.Count(u => u.Role == r) }).ToList();
            var orgs = db.Organizations.ToList();
            var byOrg = Enum.GetValues<OrganizationStatus>().Select(s => new { status = s.ToString(), count = orgs.Count(o => o.Status == s) }).ToList();
            int newUsers = users.Count(u => u.CreatedAt >= since);
            int availableDonors = users.Count(u => u.Role == UserRole.Donor && u.IsAvailable && u.Status == AccountStatus.Active);
            return new Output
            {
                Data = new { totalUsers = users.Count, byRole, institutionsByStatus = byOrg, availableDonors, suspendedUsers = users.Count(u => u.Status == AccountStatus.Suspended), newUsersInPeriod = newUsers, periodDays = days },
                Blocks = new List<object>
                {
                    Bars("Users by role", byRole.Select(r => (r.role, (double)r.count))),
                    Table("Site statistics", new[] { "Item", "Value" }, new List<object?[]> { new object?[] { "Total users", users.Count }, new object?[] { "Available donors", availableDonors }, new object?[] { $"New users (last {days} days)", newUsers }, new object?[] { "Suspended users", users.Count(u => u.Status == AccountStatus.Suspended) } }.Concat(byOrg.Select(o => new object?[] { "Institutions — " + o.status, o.count })))
                }
            };
        }

        private Output PendingItems()
        {
            var orgs = db.Organizations.Where(o => o.Status == OrganizationStatus.Pending).OrderBy(o => o.RegisteredAt).Take(15).ToList();
            int orgCount = db.Organizations.Count(o => o.Status == OrganizationStatus.Pending);
            var venues = db.VenueRequests.Where(v => v.Status == VenueRequestStatus.Pending).OrderBy(v => v.CreatedAt).Take(15).ToList();
            int venueCount = db.VenueRequests.Count(v => v.Status == VenueRequestStatus.Pending);
            int bookingCount = db.HallBookings.Count(b => b.Status == HallBookingStatus.PendingApproval);
            int reportCount = db.Reports.Count(r => r.Status == ReportStatus.New);
            int highReports = db.Reports.Count(r => r.Status == ReportStatus.New && r.Priority == ReportPriority.High);
            return new Output
            {
                Data = new { institutionsPending = orgCount, venueRequestsPending = venueCount, hallBookingsPending = bookingCount, newReports = reportCount, highPriorityReports = highReports, oldestInstitution = orgs.FirstOrDefault()?.Name, oldestVenueRequest = venues.FirstOrDefault()?.Name },
                Blocks = new List<object>
                {
                    Table("Waiting for the admin", new[] { "Item", "Count" }, new[] { new object?[] { "Institutions", orgCount }, new object?[] { "Venue requests", venueCount }, new object?[] { "Hall bookings", bookingCount }, new object?[] { "New reports", reportCount }, new object?[] { "High-priority reports", highReports } }),
                    Table("Pending institutions", new[] { "Name", "City", "Registered" }, orgs.Select(o => new object?[] { o.Name, o.City, o.RegisteredAt.ToLocalTime().ToString("yyyy-MM-dd") })),
                    Table("Pending venue requests", new[] { "Id", "Venue", "Governorate", "Price (JOD)", "Sent" }, venues.Select(v => new object?[] { v.Id, v.Name, v.Governorate, v.Price.ToString("0.##"), v.CreatedAt.ToLocalTime().ToString("yyyy-MM-dd") }))
                }
            };
        }

        private Output PaymentsSummary(int days)
        {
            var since = SinceUtc(days);
            var paid = db.HallBookings.Include(b => b.Hall).Where(b => (b.Status == HallBookingStatus.Paid || b.Status == HallBookingStatus.Completed) && b.PaidAt != null && b.PaidAt >= since).ToList();
            var unsettled = paid.Where(b => b.HallShare > 0 && string.IsNullOrEmpty(b.StripeTransferId)).ToList();
            var ads = db.Advertisements.Where(a => !a.AwaitingPayment && a.CreatedAt >= since).ToList();
            return new Output
            {
                Data = new
                {
                    periodDays = days, paidBookings = paid.Count, bookingsTotal = Money(paid.Sum(b => b.Price)),
                    bloodLinkFee30 = Money(paid.Sum(b => b.PlatformFee)), hallsShare70 = Money(paid.Sum(b => b.HallShare)),
                    unsettledHallShares = unsettled.Count, unsettledAmount = Money(unsettled.Sum(b => b.HallShare)),
                    adsRevenue = Money(ads.Sum(a => a.TotalPaid)), adsCount = ads.Count
                },
                Blocks = new List<object>
                {
                    Table($"Payments — last {days} days", new[] { "Item", "Value" }, new[]
                    {
                        new object?[] { "Paid hall bookings", paid.Count }, new object?[] { "Bookings total", Money(paid.Sum(b => b.Price)) },
                        new object?[] { "BloodLink fee (30%)", Money(paid.Sum(b => b.PlatformFee)) }, new object?[] { "Halls' share (70%)", Money(paid.Sum(b => b.HallShare)) },
                        new object?[] { "Shares not yet sent to halls", unsettled.Count + " (" + Money(unsettled.Sum(b => b.HallShare)) + ")" }, new object?[] { "Ads revenue", Money(ads.Sum(a => a.TotalPaid)) }
                    }),
                    Table("Hall shares not yet sent", new[] { "Booking", "Hall", "Share (JOD)", "Paid on" }, unsettled.Take(20).Select(b => new object?[] { "#" + b.Id, b.Hall.Name, b.HallShare.ToString("0.##"), b.PaidAt?.ToLocalTime().ToString("yyyy-MM-dd") }))
                }
            };
        }

        private Output RevenueByHall(int days)
        {
            var since = SinceUtc(days);
            var paid = db.HallBookings.Include(b => b.Hall).Where(b => (b.Status == HallBookingStatus.Paid || b.Status == HallBookingStatus.Completed) && b.PaidAt != null && b.PaidAt >= since).ToList();
            var rows = paid.GroupBy(b => b.Hall.Name).Select(g => new { hall = g.Key, governorate = g.First().Hall.Governorate, bookings = g.Count(), total = g.Sum(b => b.Price), fee = g.Sum(b => b.PlatformFee) }).OrderByDescending(r => r.total).ToList();
            return new Output
            {
                Data = new { periodDays = days, halls = rows.Select(r => new { r.hall, r.governorate, r.bookings, total = Money(r.total), bloodLinkFee = Money(r.fee) }) },
                Blocks = new List<object> { Bars($"Revenue by hall — last {days} days (JOD)", rows.Select(r => (r.hall, (double)r.total)), "JOD"), Table("Revenue by hall", new[] { "Hall", "Governorate", "Bookings", "Total (JOD)", "BloodLink fee (JOD)" }, rows.Select(r => new object?[] { r.hall, r.governorate, r.bookings, r.total.ToString("0.##"), r.fee.ToString("0.##") })) }
            };
        }

        private Output ActivityLog(int hours)
        {
            var since = DateTime.UtcNow.AddHours(-hours);
            var list = db.AdminActivityLogs.Include(a => a.Admin).Where(a => a.CreatedAt >= since).OrderByDescending(a => a.CreatedAt).Take(40).ToList();
            return new Output
            {
                Data = new { hours, count = list.Count, actions = list.Take(15).Select(a => new { when = a.CreatedAt.ToLocalTime().ToString("yyyy-MM-dd HH:mm"), who = a.Admin?.FullName ?? "System", what = a.Text }) },
                Blocks = new List<object> { Table($"Admin activity — last {hours} hours", new[] { "When", "Who", "Action" }, list.Select(a => new object?[] { a.CreatedAt.ToLocalTime().ToString("yyyy-MM-dd HH:mm"), a.Admin?.FullName ?? "System", a.Text })) }
            };
        }

        private Output TopHospitals(int days)
        {
            var since = SinceDate(days);
            var records = db.DonationRecords.Include(r => r.Organization).Where(r => r.OrganizationId != null && r.DonationDate >= since).ToList();
            var rows = records.GroupBy(r => r.Organization!.Name).Select(g => new { hospital = g.Key, donations = g.Count(), units = g.Sum(r => r.Units) }).OrderByDescending(r => r.donations).Take(10).ToList();
            return new Output
            {
                Data = new { periodDays = days, hospitals = rows },
                Blocks = new List<object> { Bars($"Donations by hospital — last {days} days", rows.Select(r => (r.hospital, (double)r.donations))), Table("Most active hospitals", new[] { "Hospital", "Donations", "Units" }, rows.Select(r => new object?[] { r.hospital, r.donations, r.units })) }
            };
        }

        // Supply (available donors) against demand (requests).
        private Output BloodDemand(int days, string groupBy)
        {
            var since = SinceUtc(days);
            var requests = db.BloodRequests.Include(r => r.Hospital).Where(r => r.CreatedAt >= since).ToList();
            var donors = db.Users.Where(u => u.Role == UserRole.Donor && u.IsAvailable && u.Status == AccountStatus.Active).ToList();

            List<(string Key, int Demand, int Supply)> rows;
            if (groupBy == "city")
            {
                var cities = Format.Cities.Keys.ToList();
                rows = cities.Select(c => (c, requests.Count(r => r.Hospital != null && r.Hospital.City == c), donors.Count(d => d.City == c))).Where(r => r.Item2 + r.Item3 > 0).ToList();
            }
            else rows = BloodOrder.Select(t => (t, requests.Count(r => Format.Blood(r.BloodType) == t), donors.Count(d => Format.Blood(d.BloodType) == t))).ToList();

            var gap = rows.Where(r => r.Demand > r.Supply).Select(r => r.Key).ToList();
            return new Output
            {
                Data = new { periodDays = days, groupedBy = groupBy == "city" ? "city" : "blood_type", rows = rows.Select(r => new { r.Key, requests = r.Demand, availableDonors = r.Supply }), shortage = gap },
                Blocks = new List<object> { Bars($"Requests by {(groupBy == "city" ? "city" : "blood type")} — last {days} days", rows.Select(r => (r.Key, (double)r.Demand))), Table("Supply vs demand", new[] { groupBy == "city" ? "City" : "Blood type", "Requests", "Available donors", "Gap" }, rows.Select(r => new object?[] { r.Key, r.Demand, r.Supply, r.Demand > r.Supply ? "Shortage" : "OK" })) }
            };
        }

        private Output QualityReport(int days)
        {
            var since = SinceUtc(days);
            var appts = db.DonationAppointments.Where(a => a.CreatedAt >= since).ToList();
            var venues = db.VenueRequests.Where(v => v.CreatedAt >= since).ToList();
            var bookings = db.HallBookings.Where(b => b.CreatedAt >= since).ToList();
            var orgs = db.Organizations.Where(o => o.DecidedAt != null && o.SubmittedAt != null && o.DecidedAt >= since).ToList();

            double orgHours = orgs.Count == 0 ? 0 : Math.Round(orgs.Average(o => (o.DecidedAt!.Value - o.SubmittedAt!.Value).TotalHours), 1);
            var reviewedVenues = venues.Where(v => v.ReviewedAt != null).ToList();
            double venueHours = reviewedVenues.Count == 0 ? 0 : Math.Round(reviewedVenues.Average(v => (v.ReviewedAt!.Value - v.CreatedAt).TotalHours), 1);
            var reasons = appts.Where(a => !string.IsNullOrWhiteSpace(a.DeclineReason)).GroupBy(a => a.DeclineReason!.Trim()).Select(g => new { reason = g.Key, count = g.Count() }).OrderByDescending(g => g.count).Take(5).ToList();

            var summary = new List<object?[]>
            {
                new object?[] { "Appointments declined", appts.Count(a => a.Status == AppointmentStatus.Declined) },
                new object?[] { "Appointments cancelled", appts.Count(a => a.Status == AppointmentStatus.Cancelled) },
                new object?[] { "Institutions rejected", orgs.Count(o => o.Status == OrganizationStatus.Rejected) },
                new object?[] { "Venue requests rejected", venues.Count(v => v.Status == VenueRequestStatus.Rejected) },
                new object?[] { "Hall bookings rejected", bookings.Count(b => b.Status == HallBookingStatus.Rejected) },
                new object?[] { "Avg institution review time (hours)", orgHours },
                new object?[] { "Avg venue review time (hours)", venueHours }
            };
            return new Output
            {
                Data = new { periodDays = days, summary = summary.Select(s => new { item = s[0], value = s[1] }), topDeclineReasons = reasons },
                Blocks = new List<object> { Table($"Quality — last {days} days", new[] { "Item", "Value" }, summary), Table("Top decline reasons", new[] { "Reason", "Count" }, reasons.Select(r => new object?[] { r.reason, r.count })) }
            };
        }

        // Things an admin may want to look at. These are signals, not proof.
        private Output SuspiciousActivity()
        {
            var phones = db.Users.Where(u => u.Phone != null && u.Phone != "").AsEnumerable()
                .GroupBy(u => u.Phone!.Trim()).Where(g => g.Count() > 1)
                .Select(g => new { phone = g.Key, accounts = g.Count(), names = string.Join(", ", g.Select(u => u.FullName).Take(4)) }).Take(20).ToList();

            var week = DateTime.UtcNow.AddDays(-7);
            var heavy = db.BloodRequests.Include(r => r.Recipient).Where(r => r.CreatedAt >= week).AsEnumerable()
                .GroupBy(r => r.Recipient.FullName).Where(g => g.Count() >= 5)
                .Select(g => new { user = g.Key, requestsLast7Days = g.Count() }).OrderByDescending(g => g.requestsLast7Days).Take(20).ToList();

            return new Output
            {
                Data = new { sharedPhones = phones, usersWithManyRequests = heavy, note = "These are only signals to check. They are not proof of misuse." },
                Blocks = new List<object>
                {
                    Table("Phone numbers used by several accounts", new[] { "Phone", "Accounts", "Names" }, phones.Select(p => new object?[] { p.phone, p.accounts, p.names })),
                    Table("Users with 5+ requests in 7 days", new[] { "User", "Requests" }, heavy.Select(h => new object?[] { h.user, h.requestsLast7Days }))
                }
            };
        }

        // This month against last month.
        private Output MonthlyReport()
        {
            var now = DateTime.UtcNow;
            var thisStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            var lastStart = thisStart.AddMonths(-1);
            var thisDate = DateOnly.FromDateTime(thisStart);
            var lastDate = DateOnly.FromDateTime(lastStart);

            int Users(DateTime from, DateTime to) => db.Users.Count(u => u.CreatedAt >= from && u.CreatedAt < to);
            int Donations(DateOnly from, DateOnly to) => db.DonationRecords.Count(r => r.DonationDate >= from && r.DonationDate < to);
            int Requests(DateTime from, DateTime to) => db.BloodRequests.Count(r => r.CreatedAt >= from && r.CreatedAt < to);
            decimal Revenue(DateTime from, DateTime to) =>
                db.HallBookings.Where(b => (b.Status == HallBookingStatus.Paid || b.Status == HallBookingStatus.Completed) && b.PaidAt >= from && b.PaidAt < to).Select(b => b.PlatformFee).AsEnumerable().Sum()
                + db.Advertisements.Where(a => !a.AwaitingPayment && a.CreatedAt >= from && a.CreatedAt < to).Select(a => a.TotalPaid).AsEnumerable().Sum();

            string Change(decimal now_, decimal before) => before == 0 ? (now_ == 0 ? "0%" : "new") : Math.Round((now_ - before) * 100 / before) + "%";

            var rows = new List<(string Item, decimal This, decimal Last)>
            {
                ("New users", Users(thisStart, thisStart.AddMonths(1)), Users(lastStart, thisStart)),
                ("Donations", Donations(thisDate, thisDate.AddMonths(1)), Donations(lastDate, thisDate)),
                ("Blood requests", Requests(thisStart, thisStart.AddMonths(1)), Requests(lastStart, thisStart)),
                ("BloodLink revenue (JOD)", Revenue(thisStart, thisStart.AddMonths(1)), Revenue(lastStart, thisStart))
            };
            return new Output
            {
                Data = new { thisMonth = thisStart.ToString("yyyy-MM"), lastMonth = lastStart.ToString("yyyy-MM"), rows = rows.Select(r => new { r.Item, thisMonth = r.This, lastMonth = r.Last, change = Change(r.This, r.Last) }), note = "Revenue = the 30% fee of paid hall bookings + paid ads." },
                Blocks = new List<object> { Table("This month vs last month", new[] { "Item", "This month", "Last month", "Change" }, rows.Select(r => new object?[] { r.Item, r.This.ToString("0.##"), r.Last.ToString("0.##"), Change(r.This, r.Last) })) }
            };
        }

        // Facts that help the admin decide on one venue request. The decision stays with the admin.
        private Output VenueReview(int id, string name)
        {
            var q = db.VenueRequests.Include(v => v.Documents).AsQueryable();
            var v = id > 0 ? q.FirstOrDefault(x => x.Id == id)
                           : q.Where(x => x.Name.Contains(name)).OrderByDescending(x => x.CreatedAt).FirstOrDefault();
            if (v == null) return new Output { Data = new { error = "Venue request not found." } };

            // the owner's other requests (same account or same email)
            var others = db.VenueRequests.Where(x => x.Id != v.Id && ((v.RequestedById != null && x.RequestedById == v.RequestedById) || x.Email == v.Email)).ToList();
            var facts = new List<object?[]>
            {
                new object?[] { "Request id", v.Id }, new object?[] { "Venue", v.Name }, new object?[] { "Owner entity", v.OwnerName + " (" + v.EntityType + ")" },
                new object?[] { "Governorate / location", v.Governorate + " — " + v.Location }, new object?[] { "Capacity", v.Capacity }, new object?[] { "Price (JOD)", v.Price.ToString("0.##") },
                new object?[] { "Status", v.Status }, new object?[] { "Documents uploaded", v.Documents.Count }, new object?[] { "Bank details complete", !string.IsNullOrWhiteSpace(v.Iban) && !string.IsNullOrWhiteSpace(v.BankName) },
                new object?[] { "Owner's other requests", others.Count + " (approved " + others.Count(o => o.Status == VenueRequestStatus.Approved) + ", rejected " + others.Count(o => o.Status == VenueRequestStatus.Rejected) + ")" }
            };
            return new Output
            {
                Data = new { id = v.Id, venue = v.Name, owner = v.OwnerName, entityType = v.EntityType, governorate = v.Governorate, capacity = v.Capacity, price = Money(v.Price), status = v.Status.ToString(), documents = v.Documents.Select(d => d.Label), bankDetailsComplete = !string.IsNullOrWhiteSpace(v.Iban), ownerOtherRequests = new { total = others.Count, approved = others.Count(o => o.Status == VenueRequestStatus.Approved), rejected = others.Count(o => o.Status == VenueRequestStatus.Rejected) }, descriptionText = v.Description },
                Blocks = new List<object> { Table("Venue request", new[] { "Item", "Value" }, facts) }
            };
        }
    }
}

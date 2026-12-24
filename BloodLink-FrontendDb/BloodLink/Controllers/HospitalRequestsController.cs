using System.Data;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.Forms;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // Hospital → Blood requests (hospital-requests.js): a hospital asks the other hospitals for blood.
    //   GET  /api/hospital/blood-requests                  my stock + requests I can help + my requests
    //   POST /api/hospital/blood-requests                  ask for blood
    //   GET  /api/hospital/blood-requests/helpers?type=O-  how many hospitals can help now
    //   PUT  /api/hospital/blood-requests/{id}/cancel      cancel my request
    //   POST /api/hospital/blood-requests/{id}/help        send units to another hospital
    //   PUT  /api/hospital/blood-helps/{id}                sent | received | cancel
    //   GET/POST /api/hospital/blood-helps/{id}/messages   chat between the two hospitals
    [Authorize(Roles = "Hospital")]
    [ActiveHospital]
    public class HospitalRequestsController : BaseController
    {
        // A hospital cannot help if its own stock would go below this number.
        private const int MinimumStock = 15;

        public HospitalRequestsController(BloodLinkDbContext db) : base(db) { }

        private int MyOrgId()
        {
            return CurrentUser()?.OrganizationId ?? 0;
        }

        // ---------------- The page ----------------

        [HttpGet("/api/hospital/blood-requests")]
        public IActionResult All()
        {
            CloseOldRequests();
            int me = MyOrgId();
            var myOrg = db.Organizations.Find(me);
            if (myOrg == null) return Error("Hospital not found.", 404);

            var stock = Enum.GetValues<BloodType>().Select(type => new
            {
                type = Format.Blood(type),
                units = StockOf(me, type),
                spare = SpareUnits(me, type)      // units I can give to others
            });

            var all = db.HospitalRequests
                .Include(r => r.Organization)
                .Include(r => r.Helps).ThenInclude(h => h.Organization)
                .Include(r => r.Helps).ThenInclude(h => h.Messages)
                .AsSplitQuery()
                .Where(r => r.OrganizationId == me
                    || r.Status == HospitalRequestStatus.Open
                    || r.Helps.Any(h => h.OrganizationId == me && h.Status != HospitalHelpStatus.Cancelled))
                .ToList();

            // My requests: the open ones first, then the newest.
            var mine = all.Where(r => r.OrganizationId == me)
                .OrderBy(r => r.Status == HospitalRequestStatus.Open ? 0 : 1).ThenByDescending(r => r.CreatedAt)
                .Select(r => RequestJson(r, myOrg));

            // Other hospitals: requests that still need units, and requests I already help with.
            // Urgent first, then the nearest.
            var incoming = all.Where(r => r.OrganizationId != me)
                .Where(r => UnitsLeft(r) > 0 && r.Status == HospitalRequestStatus.Open || MyHelp(r, me) != null)
                .OrderBy(r => HelpOrder(MyHelp(r, me)))
                .ThenByDescending(r => r.Priority)
                .ThenBy(r => Km(myOrg, r.Organization) ?? 9999)
                .Select(r => RequestJson(r, myOrg));

            return Json(new { stock, incoming, mine });
        }

        // Before sending a request: how many hospitals have this blood type to give?
        // We send only the count and the nearest name, never the stock of other hospitals.
        [HttpGet("/api/hospital/blood-requests/helpers")]
        public IActionResult Helpers(string type)
        {
            var bloodType = Format.ParseBlood(type);
            if (bloodType == null) return Error("Please choose a blood type.");

            var myOrg = db.Organizations.Find(MyOrgId());
            if (myOrg == null) return Error("Hospital not found.", 404);

            var helpers = db.Organizations
                .Where(o => o.Id != myOrg.Id && o.Status == OrganizationStatus.Active)
                .ToList()
                .Where(o => SpareUnits(o.Id, bloodType.Value) > 0)
                .OrderBy(o => Km(myOrg, o) ?? 9999)
                .ToList();

            var nearest = helpers.FirstOrDefault();
            return Json(new
            {
                count = helpers.Count,
                nearest = nearest?.Name ?? "",
                km = nearest == null ? null : Km(myOrg, nearest)
            });
        }

        // ---------------- My request ----------------

        [HttpPost("/api/hospital/blood-requests")]
        public IActionResult Create([FromBody] HospitalRequestForm form)
        {
            CloseOldRequests();
            int me = MyOrgId();

            var type = Format.ParseBlood(form.Type);
            if (type == null) return Error("Please choose a blood type.");
            if (form.Units < 1 || form.Units > 100) return Error("The number of units must be between 1 and 100.");
            if (!Enum.TryParse<RequestPriority>(form.Priority, out var priority) || !Enum.IsDefined(priority)) return Error("Please choose a priority.");
            if (form.NeedBy == null || form.NeedBy <= DateTimeOffset.UtcNow) return Error("The deadline must be in the future.");
            if (form.NeedBy > DateTimeOffset.UtcNow.AddDays(30)) return Error("The deadline can't be more than 30 days away.");
            if (form.Note?.Trim().Length > 300) return Error("The note is too long.");

            bool alreadyOpen = db.HospitalRequests.Any(r =>
                r.OrganizationId == me && r.BloodType == type && r.Status == HospitalRequestStatus.Open);
            if (alreadyOpen) return Error($"You already have an open request for {Format.Blood(type)}.", 409);

            var request = new HospitalRequest
            {
                OrganizationId = me,
                BloodType = type.Value,
                Units = form.Units,
                Priority = priority,
                NeedBy = form.NeedBy.Value.UtcDateTime,
                Note = string.IsNullOrWhiteSpace(form.Note) ? null : form.Note.Trim()
            };
            db.HospitalRequests.Add(request);
            db.SaveChanges();
            return Json(new { id = request.Id });
        }

        [HttpPut("/api/hospital/blood-requests/{id}/cancel")]
        public IActionResult Cancel(int id)
        {
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);

            var request = db.HospitalRequests.Include(r => r.Helps).FirstOrDefault(r => r.Id == id);
            if (request == null) return Error("Request not found.", 404);
            if (request.OrganizationId != MyOrgId()) return Error("This is not your request.", 403);
            if (request.Status != HospitalRequestStatus.Open) return Error("This request is already closed.", 409);
            if (request.Helps.Any(h => h.Status == HospitalHelpStatus.OnTheWay))
                return Error("Blood is already on the way, so the request can't be cancelled.", 409);

            request.Status = HospitalRequestStatus.Cancelled;
            CancelUnsentHelps(request);
            db.SaveChanges();
            transaction.Commit();
            return Json(new { ok = true });
        }

        // ---------------- Helping another hospital ----------------

        [HttpPost("/api/hospital/blood-requests/{id}/help")]
        public IActionResult Help(int id, [FromBody] HospitalHelpForm form)
        {
            CloseOldRequests();
            int me = MyOrgId();

            // Two hospitals may press "Help them" at the same moment.
            // "Serializable" lets only one of them succeed, so the units are never promised twice.
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);

            var request = db.HospitalRequests.Include(r => r.Helps).FirstOrDefault(r => r.Id == id);
            if (request == null) return Error("Request not found.", 404);
            if (request.OrganizationId == me) return Error("This is your own request.");
            if (request.Status != HospitalRequestStatus.Open) return Error("This request is already closed.", 409);
            if (MyHelp(request, me) != null) return Error("You are already helping with this request.", 409);

            int left = UnitsLeft(request);
            if (left == 0) return Error("Other hospitals already covered this request.", 409);
            if (form.Units < 1) return Error("Please choose at least 1 unit.");
            if (form.Units > left) return Error($"This request needs only {left} more units.", 409);

            int spare = SpareUnits(me, request.BloodType);
            if (form.Units > spare)
                return Error($"You can give up to {spare} units, so your stock stays at {MinimumStock} or more.", 409);

            db.HospitalHelps.Add(new HospitalHelp { HospitalRequestId = id, OrganizationId = me, Units = form.Units });
            db.SaveChanges();
            transaction.Commit();
            return Json(new { ok = true });
        }

        [HttpPut("/api/hospital/blood-helps/{id}")]
        public IActionResult NextStep(int id, [FromBody] HospitalHelpActionForm form)
        {
            CloseOldRequests();
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);

            var help = db.HospitalHelps
                .Include(h => h.HospitalRequest).ThenInclude(r => r.Helps)
                .FirstOrDefault(h => h.Id == id);
            if (help == null) return Error("This help was not found.", 404);

            int me = MyOrgId();
            var request = help.HospitalRequest;
            bool iSend = help.OrganizationId == me;
            bool iReceive = request.OrganizationId == me;
            if (!iSend && !iReceive) return Error("This is not your request.", 403);

            if (form.Action == "sent" && iSend && help.Status == HospitalHelpStatus.Accepted)
            {
                help.Status = HospitalHelpStatus.OnTheWay;
                help.SentAt = DateTime.UtcNow;
            }
            else if (form.Action == "cancel" && iSend && help.Status == HospitalHelpStatus.Accepted)
            {
                help.Status = HospitalHelpStatus.Cancelled;   // the units are needed again
            }
            else if (form.Action == "received" && iReceive && help.Status == HospitalHelpStatus.OnTheWay)
            {
                help.Status = HospitalHelpStatus.Received;
                help.ReceivedAt = DateTime.UtcNow;

                // Move the units from one stock to the other.
                ChangeStock(help.OrganizationId, request.BloodType, -help.Units);
                ChangeStock(request.OrganizationId, request.BloodType, help.Units);

                int received = request.Helps.Where(h => h.Status == HospitalHelpStatus.Received).Sum(h => h.Units);
                if (received >= request.Units) request.Status = HospitalRequestStatus.Completed;
            }
            else
            {
                return Error("This step is not possible now. Please refresh the page.", 409);
            }

            db.SaveChanges();
            transaction.Commit();
            return Json(new { ok = true });
        }

        // ---------------- Chat ----------------

        [HttpGet("/api/hospital/blood-helps/{id}/messages")]
        public IActionResult Messages(int id)
        {
            int me = MyOrgId();
            if (!IsMyChat(id, me)) return Error("Chat not found.", 404);

            var messages = db.HospitalHelpMessages.Where(m => m.HospitalHelpId == id).OrderBy(m => m.SentAt).ToList();

            // Opening the chat marks the messages of the other hospital as read.
            foreach (var message in messages.Where(m => m.OrganizationId != me && m.ReadAt == null))
                message.ReadAt = DateTime.UtcNow;
            db.SaveChanges();

            return Json(messages.Select(m => new { id = m.Id, mine = m.OrganizationId == me, text = m.Text, at = Format.Iso(m.SentAt) }));
        }

        [HttpPost("/api/hospital/blood-helps/{id}/messages")]
        public IActionResult SendMessage(int id, [FromBody] HospitalMessageForm form)
        {
            int me = MyOrgId();
            if (!IsMyChat(id, me)) return Error("Chat not found.", 404);

            string text = form.Text.Trim();
            if (text == "") return Error("Please write a message.");
            if (text.Length > 500) return Error("The message is too long.");

            db.HospitalHelpMessages.Add(new HospitalHelpMessage { HospitalHelpId = id, OrganizationId = me, Text = text });
            db.SaveChanges();
            return Json(new { ok = true });
        }

        // Only the two hospitals of a help can read its chat.
        private bool IsMyChat(int helpId, int me)
        {
            return db.HospitalHelps.Any(h => h.Id == helpId && (h.OrganizationId == me || h.HospitalRequest.OrganizationId == me));
        }

        // ---------------- Small helpers ----------------

        private int StockOf(int orgId, BloodType type)
        {
            return db.BloodInventory.Where(i => i.OrganizationId == orgId && i.BloodType == type).Select(i => i.Units).FirstOrDefault();
        }

        // Units a hospital can give = its stock − units it already promised − the minimum stock.
        private int SpareUnits(int orgId, BloodType type)
        {
            int promised = db.HospitalHelps
                .Where(h => h.OrganizationId == orgId && h.HospitalRequest.BloodType == type
                    && (h.Status == HospitalHelpStatus.Accepted || h.Status == HospitalHelpStatus.OnTheWay))
                .Sum(h => h.Units);
            return Math.Max(0, StockOf(orgId, type) - promised - MinimumStock);
        }

        private void ChangeStock(int orgId, BloodType type, int change)
        {
            var row = db.BloodInventory.FirstOrDefault(i => i.OrganizationId == orgId && i.BloodType == type);
            if (row == null)
            {
                row = new BloodInventory { OrganizationId = orgId, BloodType = type };
                db.BloodInventory.Add(row);
            }
            row.Units = Math.Max(0, row.Units + change);
            row.UpdatedAt = DateTime.UtcNow;
        }

        // Units that no hospital covered yet.
        private static int UnitsLeft(HospitalRequest request)
        {
            int covered = request.Helps.Where(h => h.Status != HospitalHelpStatus.Cancelled).Sum(h => h.Units);
            return Math.Max(0, request.Units - covered);
        }

        private static HospitalHelp? MyHelp(HospitalRequest request, int me)
        {
            return request.Helps.FirstOrDefault(h => h.OrganizationId == me && h.Status != HospitalHelpStatus.Cancelled);
        }

        // Order of the list: blood I must send, requests that need help, blood on the way, finished.
        private static int HelpOrder(HospitalHelp? myHelp)
        {
            if (myHelp == null) return 1;
            if (myHelp.Status == HospitalHelpStatus.Accepted) return 0;
            if (myHelp.Status == HospitalHelpStatus.OnTheWay) return 2;
            return 3;
        }

        private static void CancelUnsentHelps(HospitalRequest request)
        {
            foreach (var help in request.Helps.Where(h => h.Status == HospitalHelpStatus.Accepted))
                help.Status = HospitalHelpStatus.Cancelled;
        }

        // The deadline passed → help that was not sent is cancelled, and the request closes
        // if it is not fully covered. Blood that is on the way can still be received.
        private void CloseOldRequests()
        {
            var old = db.HospitalRequests.Include(r => r.Helps)
                .Where(r => r.Status == HospitalRequestStatus.Open && r.NeedBy < DateTime.UtcNow)
                .ToList();
            foreach (var request in old)
            {
                CancelUnsentHelps(request);
                if (UnitsLeft(request) > 0) request.Status = HospitalRequestStatus.Expired;
            }
            db.SaveChanges();
        }

        // Distance between two hospitals (centre of each city). Null when we don't know the city.
        private static double? Km(Organization a, Organization b)
        {
            if (!Format.Cities.TryGetValue(a.City, out var p1) || !Format.Cities.TryGetValue(b.City, out var p2)) return null;
            return Math.Round(Format.DistanceKm(p1.Lat, p1.Lng, p2.Lat, p2.Lng));
        }

        // A request for the page. The owner sees every help; another hospital sees only its own help.
        private static object RequestJson(HospitalRequest r, Organization myOrg)
        {
            bool mine = r.OrganizationId == myOrg.Id;
            return new
            {
                id = r.Id,
                hospital = r.Organization.Name,
                city = r.Organization.City,
                km = Km(myOrg, r.Organization),
                type = Format.Blood(r.BloodType),
                units = r.Units,
                left = UnitsLeft(r),
                priority = r.Priority.ToString(),
                status = r.Status.ToString(),
                needBy = Format.Iso(r.NeedBy),
                note = r.Note ?? "",
                createdAt = Format.Iso(r.CreatedAt),
                helps = r.Helps
                    .Where(h => h.Status != HospitalHelpStatus.Cancelled && (mine || h.OrganizationId == myOrg.Id))
                    .OrderBy(h => h.AcceptedAt)
                    .Select(h => new
                    {
                        id = h.Id,
                        // The name of the other hospital
                        hospital = mine ? h.Organization.Name : r.Organization.Name,
                        km = mine ? Km(myOrg, h.Organization) : Km(myOrg, r.Organization),
                        units = h.Units,
                        status = h.Status.ToString(),
                        acceptedAt = Format.Iso(h.AcceptedAt),
                        sentAt = Format.Iso(h.SentAt),
                        receivedAt = Format.Iso(h.ReceivedAt),
                        unread = h.Messages.Count(m => m.OrganizationId != myOrg.Id && m.ReadAt == null)
                    })
            };
        }
    }
}

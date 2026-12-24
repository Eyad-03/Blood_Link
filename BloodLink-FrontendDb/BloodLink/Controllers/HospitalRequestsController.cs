using System.Data;
using BloodLink.Data;
using BloodLink.Helpers;
using BloodLink.Models.Entities;
using BloodLink.Models.ViewModels;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Controllers
{
    // "Blood requests": a hospital that is short of blood asks the other hospitals.
    // The rules (spare units, distance, order of the lists) are in Helpers/HospitalExchange.cs.
    public class HospitalRequestsController : HospitalBaseController
    {
        private const int PageSize = 5;   // requests per page

        public HospitalRequestsController(BloodLinkDbContext db) : base(db) { }

        // GET: /HospitalRequests?tab=mine&page=2&open=5&chat=3
        // tab  = incoming (other hospitals) or mine
        // help = the window "How many units can you send?" for this request
        // open = the window that follows this request, chat = the help whose chat is open inside it
        public IActionResult Index(string tab = "incoming", int page = 1, int? help = null, int? open = null, int? chat = null)
        {
            var model = BuildPage(tab, page);
            var all = model.Incoming.Concat(model.Mine);
            model.Help = model.Incoming.FirstOrDefault(r => r.Id == help && model.CanHelp(r));
            model.Follow = all.FirstOrDefault(r => r.Id == open);
            model.OpenChat = chat;
            return View(model);
        }

        // ---------------- My request ----------------

        // GET: /HospitalRequests/Create   (the page was refreshed after an error) → the normal page
        [HttpGet]
        public IActionResult Create()
        {
            return RedirectToAction("Index");
        }

        // POST: /HospitalRequests/Create
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Create(NewBloodRequestViewModel newRequest)
        {
            HospitalExchange.CloseOldRequests(db);
            int me = MyOrgId;

            var type = Format.ParseBlood(newRequest.Type);
            if (type == null)
                ModelState.AddModelError("", "Please choose a blood type.");
            else if (db.HospitalRequests.Any(r => r.OrganizationId == me && r.BloodType == type && r.Status == HospitalRequestStatus.Open))
                ModelState.AddModelError("", $"You already have an open request for {Format.Blood(type)}.");

            if (newRequest.NeedBy != null && newRequest.NeedBy <= DateTime.Now)
                ModelState.AddModelError("", "The deadline must be in the future.");
            if (newRequest.NeedBy > DateTime.Now.AddDays(30))
                ModelState.AddModelError("", "The deadline can't be more than 30 days away.");

            if (!ModelState.IsValid)
            {
                var model = BuildPage("mine", 1);
                model.NewRequest = newRequest;
                model.ShowForm = true;   // the window opens again with the errors
                return View("Index", model);
            }

            db.HospitalRequests.Add(new HospitalRequest
            {
                OrganizationId = me,
                BloodType = type!.Value,
                Units = newRequest.Units,
                Priority = newRequest.Priority,
                NeedBy = newRequest.NeedBy!.Value.ToUniversalTime(),   // the database keeps the time in UTC
                Note = string.IsNullOrWhiteSpace(newRequest.Note) ? null : newRequest.Note.Trim()
            });
            db.SaveChanges();

            ShowSuccess("Your request was sent to all verified hospitals.");
            return RedirectToAction("Index", new { tab = "mine" });
        }

        // GET: /HospitalRequests/Helpers?type=O-   (for hospital-requests.js: the green line in the form)
        // How many hospitals have this blood type to give?
        // We send only the count and the nearest name, never the stock of other hospitals.
        public IActionResult Helpers(string type)
        {
            var bloodType = Format.ParseBlood(type);
            if (bloodType == null) return Error("Please choose a blood type.");

            var me = db.Organizations.Find(MyOrgId)!;
            var helpers = db.Organizations
                .Where(o => o.Id != me.Id && o.Status == OrganizationStatus.Active)
                .ToList()
                .Where(o => HospitalExchange.SpareUnits(db, o.Id, bloodType.Value) > 0)
                .OrderBy(o => HospitalExchange.Km(me, o) ?? 9999)
                .ToList();

            var nearest = helpers.FirstOrDefault();
            return Json(new
            {
                count = helpers.Count,
                nearest = nearest?.Name ?? "",
                distance = nearest == null ? "" : HospitalExchange.Distance(HospitalExchange.Km(me, nearest))
            });
        }

        // POST: /HospitalRequests/Cancel/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Cancel(int id)
        {
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);
            int me = MyOrgId;
            var request = db.HospitalRequests.Include(r => r.Helps).FirstOrDefault(r => r.Id == id && r.OrganizationId == me);
            if (request == null) return NotFound();
            if (request.Status != HospitalRequestStatus.Open) return Fail("This request is already closed.");
            if (request.Helps.Any(h => h.Status == HospitalHelpStatus.OnTheWay))
                return Fail("Blood is already on the way, so the request can't be cancelled.");

            request.Status = HospitalRequestStatus.Cancelled;
            HospitalExchange.CancelUnsentHelps(request);
            db.SaveChanges();
            transaction.Commit();

            ShowMessage("Your request was cancelled.");
            return RedirectToAction("Index", new { tab = "mine" });
        }

        // ---------------- Helping another hospital ----------------

        // POST: /HospitalRequests/Help/5
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult Help(int id, int units)
        {
            HospitalExchange.CloseOldRequests(db);

            // Two hospitals may press "Help them" at the same moment.
            // "Serializable" lets only one of them succeed, so the units are never promised twice.
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);
            int me = MyOrgId;
            var request = db.HospitalRequests.Include(r => r.Helps).FirstOrDefault(r => r.Id == id && r.OrganizationId != me);
            if (request == null) return NotFound();
            if (request.Status != HospitalRequestStatus.Open) return Fail("This request is already closed.");
            if (HospitalExchange.MyHelp(request, me) != null) return Fail("You are already helping with this request.");

            int left = HospitalExchange.UnitsLeft(request);
            int spare = HospitalExchange.SpareUnits(db, me, request.BloodType);
            if (left == 0) return Fail("Other hospitals already covered this request.");
            if (units < 1) return Fail("Please choose at least 1 unit.");
            if (units > left) return Fail($"This request needs only {left} more units.");
            if (units > spare) return Fail($"You can give up to {spare} units, so your stock stays at {HospitalExchange.MinimumStock} or more.");

            db.HospitalHelps.Add(new HospitalHelp { HospitalRequestId = id, OrganizationId = me, Units = units });
            db.SaveChanges();
            transaction.Commit();

            ShowSuccess("Thank you. Press “Mark as sent” when the blood leaves your hospital.");
            return RedirectToAction("Index", new { open = id });
        }

        // The next three buttons change one help. id = the id of the help.

        // POST: /HospitalRequests/MarkSent/3   → the blood left my hospital
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult MarkSent(int id)
        {
            var help = FindHelpISend(id);
            if (help == null) return NotFound();
            if (help.Status != HospitalHelpStatus.Accepted) return NotPossible();

            help.Status = HospitalHelpStatus.OnTheWay;
            help.SentAt = DateTime.UtcNow;
            db.SaveChanges();

            ShowMessage("Marked as sent. The other hospital was notified.");
            return GoBack("/HospitalRequests");
        }

        // POST: /HospitalRequests/StopHelping/3   → "I can't help": the units are needed again
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult StopHelping(int id)
        {
            var help = FindHelpISend(id);
            if (help == null) return NotFound();
            if (help.Status != HospitalHelpStatus.Accepted) return NotPossible();

            help.Status = HospitalHelpStatus.Cancelled;
            db.SaveChanges();

            ShowMessage("You are no longer helping with this request.");
            return GoBack("/HospitalRequests", closeWindow: true);
        }

        // POST: /HospitalRequests/MarkReceived/3   → the blood arrived at my hospital
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult MarkReceived(int id)
        {
            using var transaction = db.Database.BeginTransaction(IsolationLevel.Serializable);
            int me = MyOrgId;
            var help = db.HospitalHelps
                .Include(h => h.HospitalRequest).ThenInclude(r => r.Helps)
                .FirstOrDefault(h => h.Id == id && h.HospitalRequest.OrganizationId == me);
            if (help == null) return NotFound();
            if (help.Status != HospitalHelpStatus.OnTheWay) return NotPossible();

            help.Status = HospitalHelpStatus.Received;
            help.ReceivedAt = DateTime.UtcNow;

            // Move the units from one stock to the other.
            var request = help.HospitalRequest;
            ChangeStock(help.OrganizationId, request.BloodType, -help.Units);
            ChangeStock(request.OrganizationId, request.BloodType, help.Units);

            int received = request.Helps.Where(h => h.Status == HospitalHelpStatus.Received).Sum(h => h.Units);
            if (received >= request.Units) request.Status = HospitalRequestStatus.Completed;
            db.SaveChanges();
            transaction.Commit();

            ShowSuccess("Received. Your stock was updated.");
            return GoBack("/HospitalRequests");
        }

        // ---------------- Chat (JSON for hospital-requests.js, so new messages appear without a reload) ----------------

        // GET: /HospitalRequests/Messages/3
        [HttpGet]
        public IActionResult Messages(int id)
        {
            int me = MyOrgId;
            if (!IsMyChat(id, me)) return Error("Chat not found.", 404);

            var messages = db.HospitalHelpMessages.Where(m => m.HospitalHelpId == id).OrderBy(m => m.SentAt).ToList();

            // Opening the chat marks the messages of the other hospital as read.
            foreach (var message in messages.Where(m => m.OrganizationId != me && m.ReadAt == null))
                message.ReadAt = DateTime.UtcNow;
            db.SaveChanges();

            return Json(messages.Select(m => new { mine = m.OrganizationId == me, text = m.Text, time = Format.When(m.SentAt) }));
        }

        // POST: /HospitalRequests/SendMessage/3
        [HttpPost]
        [ValidateAntiForgeryToken]
        public IActionResult SendMessage(int id, string? text)
        {
            int me = MyOrgId;
            if (!IsMyChat(id, me)) return Error("Chat not found.", 404);

            text = (text ?? "").Trim();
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

        // ---------------- Helpers ----------------

        private HospitalRequestsViewModel BuildPage(string tab, int page)
        {
            HospitalExchange.CloseOldRequests(db);
            var me = db.Organizations.Find(MyOrgId)!;
            var model = new HospitalRequestsViewModel
            {
                Me = me,
                Tab = tab,
                Incoming = HospitalExchange.Incoming(db, me),
                Mine = HospitalExchange.Mine(db, me.Id)
            };
            foreach (string text in Format.BloodTypes)
            {
                var type = Format.ParseBlood(text)!.Value;
                model.Stock[text] = HospitalExchange.StockOf(db, me.Id, type);
                model.Spare[text] = HospitalExchange.SpareUnits(db, me.Id, type);
            }

            // Cut the list into pages. The page number must be between 1 and the last page.
            var list = tab == "mine" ? model.Mine : model.Incoming;
            model.TotalPages = Math.Max(1, (int)Math.Ceiling(list.Count / (double)PageSize));
            model.Page = Math.Clamp(page, 1, model.TotalPages);
            model.Rows = list.Skip((model.Page - 1) * PageSize).Take(PageSize).ToList();
            return model;
        }

        // A help that MY hospital gives.
        private HospitalHelp? FindHelpISend(int id)
        {
            HospitalExchange.CloseOldRequests(db);
            int me = MyOrgId;
            return db.HospitalHelps.FirstOrDefault(h => h.Id == id && h.OrganizationId == me);
        }

        private IActionResult Fail(string message)
        {
            ShowMessage(message);
            return GoBack("/HospitalRequests");
        }

        private IActionResult NotPossible()
        {
            return Fail("This step is not possible now. Please refresh the page.");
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
    }
}

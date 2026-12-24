using BloodLink.Data;
using BloodLink.Models.Entities;
using Microsoft.EntityFrameworkCore;

namespace BloodLink.Helpers
{
    // The rules of the blood requests between hospitals.
    // Used by the page (HospitalRequestsController), the sidebar number and the bell.
    public static class HospitalExchange
    {
        // A hospital cannot help if its own stock would go below this number.
        public const int MinimumStock = 15;

        // ---------------- Stock ----------------

        public static int StockOf(BloodLinkDbContext db, int orgId, BloodType type)
        {
            return db.BloodInventory.Where(i => i.OrganizationId == orgId && i.BloodType == type).Select(i => i.Units).FirstOrDefault();
        }

        // Units a hospital can give = its stock − units it already promised − the minimum stock.
        public static int SpareUnits(BloodLinkDbContext db, int orgId, BloodType type)
        {
            int promised = db.HospitalHelps
                .Where(h => h.OrganizationId == orgId && h.HospitalRequest.BloodType == type
                    && (h.Status == HospitalHelpStatus.Accepted || h.Status == HospitalHelpStatus.OnTheWay))
                .Sum(h => h.Units);
            return Math.Max(0, StockOf(db, orgId, type) - promised - MinimumStock);
        }

        // ---------------- One request ----------------

        // Units that no hospital covered yet.
        public static int UnitsLeft(HospitalRequest request)
        {
            int covered = request.Helps.Where(h => h.Status != HospitalHelpStatus.Cancelled).Sum(h => h.Units);
            return Math.Max(0, request.Units - covered);
        }

        // The help that my hospital gives to this request (null = I don't help).
        public static HospitalHelp? MyHelp(HospitalRequest request, int myOrgId)
        {
            return request.Helps.FirstOrDefault(h => h.OrganizationId == myOrgId && h.Status != HospitalHelpStatus.Cancelled);
        }

        // Distance between two hospitals (centre of each city). Null when we don't know the city.
        public static double? Km(Organization a, Organization b)
        {
            if (!Format.Cities.TryGetValue(a.City, out var p1) || !Format.Cities.TryGetValue(b.City, out var p2)) return null;
            return Math.Round(Format.DistanceKm(p1.Lat, p1.Lng, p2.Lat, p2.Lng));
        }

        // 32 -> "32 km away"
        public static string Distance(double? km)
        {
            if (km == null) return "";
            return km == 0 ? "Same city" : km + " km away";
        }

        // ---------------- The two lists ----------------

        // My requests: the open ones first, then the newest.
        public static List<HospitalRequest> Mine(BloodLinkDbContext db, int myOrgId)
        {
            return WithHelps(db)
                .Where(r => r.OrganizationId == myOrgId)
                .ToList()
                .OrderBy(r => r.Status == HospitalRequestStatus.Open ? 0 : 1).ThenByDescending(r => r.CreatedAt)
                .ToList();
        }

        // Requests of other hospitals: those that still need units, and those I already help with.
        // Urgent first, then the nearest.
        public static List<HospitalRequest> Incoming(BloodLinkDbContext db, Organization me)
        {
            return WithHelps(db)
                .Where(r => r.OrganizationId != me.Id)
                .Where(r => r.Status == HospitalRequestStatus.Open
                    || r.Helps.Any(h => h.OrganizationId == me.Id && h.Status != HospitalHelpStatus.Cancelled))
                .ToList()
                .Where(r => (r.Status == HospitalRequestStatus.Open && UnitsLeft(r) > 0) || MyHelp(r, me.Id) != null)
                .OrderBy(r => HelpOrder(MyHelp(r, me.Id)))
                .ThenByDescending(r => r.Priority)
                .ThenBy(r => Km(me, r.Organization) ?? 9999)
                .ToList();
        }

        // Does this request wait for me? I can help, or I promised blood and did not send it yet.
        public static bool WaitsForMe(BloodLinkDbContext db, HospitalRequest request, int myOrgId)
        {
            var help = MyHelp(request, myOrgId);
            if (help != null) return help.Status == HospitalHelpStatus.Accepted;
            return UnitsLeft(request) > 0 && SpareUnits(db, myOrgId, request.BloodType) > 0;
        }

        // The requests with everything the pages show about them.
        private static IQueryable<HospitalRequest> WithHelps(BloodLinkDbContext db)
        {
            return db.HospitalRequests
                .Include(r => r.Organization)
                .Include(r => r.Helps).ThenInclude(h => h.Organization)
                .Include(r => r.Helps).ThenInclude(h => h.Messages)
                .AsSplitQuery();
        }

        // Order of the list: blood I must send, requests that need help, blood on the way, finished.
        private static int HelpOrder(HospitalHelp? myHelp)
        {
            if (myHelp == null) return 1;
            if (myHelp.Status == HospitalHelpStatus.Accepted) return 0;
            if (myHelp.Status == HospitalHelpStatus.OnTheWay) return 2;
            return 3;
        }

        // ---------------- The deadline ----------------

        // The deadline passed → help that was not sent is cancelled, and the request closes
        // if it is not fully covered. Blood that is on the way can still be received.
        public static void CloseOldRequests(BloodLinkDbContext db)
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

        public static void CancelUnsentHelps(HospitalRequest request)
        {
            foreach (var help in request.Helps.Where(h => h.Status == HospitalHelpStatus.Accepted))
                help.Status = HospitalHelpStatus.Cancelled;
        }
    }
}

using BloodLink.Models.Entities;

namespace BloodLink.Helpers
{
    // The price list and the rules of the hospital advertisements.
    public static class AdRules
    {
        public const decimal VatRate = 0.16m;   // Jordan general sales tax

        // One plan: how many days the ad stays on the page, and its price in JOD.
        public record PlanInfo(AdPlan Plan, int Days, decimal Price, string[] Perks)
        {
            public decimal Vat => Math.Round(Price * VatRate, 2);
            public decimal Total => Price + Vat;
        }

        public static readonly PlanInfo[] Plans =
        {
            new(AdPlan.Basic, 7, 25, new[] { "Listed on the public ads page", "Standard placement", "7 days of visibility" }),
            new(AdPlan.Featured, 14, 50, new[] { "Highlighted card with badge", "Priority placement", "14 days of visibility" }),
            new(AdPlan.Premium, 30, 90, new[] { "Top banner spot on the ads page", "Featured badge + priority", "30 days of visibility" })
        };

        public static readonly string[] Departments =
        {
            "Orthopedics", "Cardiology", "Pediatrics", "Internal medicine", "Dermatology", "Ophthalmology", "Dental",
            "Obstetrics & gynecology", "Neurology", "Blood bank", "General / multiple"
        };

        public static readonly string[] Categories =
        {
            "Free consultation day", "Health screening", "Discounted service", "Awareness campaign", "Blood donation drive", "New service / clinic"
        };

        // "10:00 AM – 5:00 PM"
        public static string Times(Advertisement ad)
        {
            if (ad.EndTime == null) return Format.Hour(ad.StartTime);
            return Format.Hour(ad.StartTime) + " – " + Format.Hour(ad.EndTime);
        }

        // "★ Premium" or "★ Featured". The basic plan has no star.
        public static string Star(Advertisement ad)
        {
            return ad.Plan == AdPlan.Basic ? "" : "★ " + ad.Plan;
        }

        public static PlanInfo PlanOf(AdPlan plan)
        {
            return Plans.First(p => p.Plan == plan);
        }

        // The status is not saved in the database. We calculate it from the dates.
        public static string Status(Advertisement ad)
        {
            var today = DateOnly.FromDateTime(DateTime.Now);
            if (ad.IsCancelled) return "Stopped";
            if (ad.AwaitingPayment) return "Unpaid";
            if (ad.StartDate > today) return "Scheduled";
            if (ad.EndDate < today) return "Expired";
            return "Active";
        }

        // An ad that is paid late starts on the day of the payment, so the hospital does not lose days.
        public static void MoveToToday(Advertisement ad)
        {
            var today = DateOnly.FromDateTime(DateTime.Now);
            if (ad.StartDate >= today) return;
            ad.StartDate = today;
            ad.EndDate = today.AddDays(PlanOf(ad.Plan).Days - 1);
        }
    }
}

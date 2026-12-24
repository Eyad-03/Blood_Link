using BloodLink.Models.Entities;

namespace BloodLink.Models.ViewModels
{
    // The first page of the hospital dashboard (Views/Hospital/Index.cshtml).
    public class HospitalHomeViewModel
    {
        public string HospitalName { get; set; } = "";

        // ---------- 1. The blood stock ----------
        public Dictionary<string, int> Stock { get; set; } = new();   // { "O+": 52, "O-": 5, ... }

        public int Total => Stock.Values.Sum();

        // The types under the minimum, the lowest first.
        public List<KeyValuePair<string, int>> Low => Stock.Where(s => s.Value < 15).OrderBy(s => s.Value).ToList();

        // The same limits everywhere: under 8 = critical, under 15 = low.
        public static string Level(int units)
        {
            if (units < 8) return "critical";
            if (units < 15) return "low";
            return "";
        }

        // ---------- 2. The donation records of this hospital ----------
        public List<DonationRecord> Records { get; set; } = new();

        public List<DonationRecord> ThisMonth => InMonth(DateTime.Now);
        public List<DonationRecord> LastMonth => InMonth(DateTime.Now.AddMonths(-1));

        private List<DonationRecord> InMonth(DateTime month)
        {
            return Records.Where(r => r.DonationDate.Year == month.Year && r.DonationDate.Month == month.Month).ToList();
        }

        public static int CountVerified(List<DonationRecord> records)
        {
            return records.Count(r => r.Status == DonationRecordStatus.Verified);
        }

        // Percent(3, 4) → 75     (nothing yet → 0, because we cannot divide by 0)
        public static int Percent(int part, int all)
        {
            return all == 0 ? 0 : (int)Math.Round(part * 100.0 / all);
        }

        // ---------- 3. The donors of the site ----------
        public int Donors { get; set; }
        public int NewDonors { get; set; }         // joined this month
        public int AvailableDonors { get; set; }

        // ---------- 4. The charts ----------
        public int Range { get; set; }             // 7 = days, 6 or 12 = months
        public DonationsChart Chart { get; set; } = new();
        public List<int> WeeklyUnits { get; set; } = new();   // units of the last 8 weeks, this week is the last one
    }

    // The two lines of "Donation verification overview". hospital-charts.js draws them.
    public class DonationsChart
    {
        public List<string> Labels { get; set; } = new();     // "Jul", "Aug", ...  or "Mon", "Tue", ...
        public List<int> Records { get; set; } = new();
        public List<int> Verified { get; set; } = new();
    }
}

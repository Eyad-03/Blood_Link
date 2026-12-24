namespace BloodLink.Models.ViewModels
{
    // The first page of the hospital dashboard (Views/Hospital/Index.cshtml).
    public class HospitalHomeViewModel
    {
        public string HospitalName { get; set; } = "";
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
    }
}

namespace BloodLink.Models.ViewModels
{
    // The numbers of a line chart: one value for each of the last 6 months.
    // The view writes them in the page, and dashboard-charts.js draws them.
    public class MonthsChart
    {
        public List<string> Months { get; set; } = new();    // "Jul", "Aug", ...
        public List<ChartLine> Lines { get; set; } = new();

        private readonly DateTime firstMonth;

        public MonthsChart()
        {
            var now = DateTime.Now;
            firstMonth = new DateTime(now.Year, now.Month, 1).AddMonths(-5);
            for (int i = 0; i < 6; i++) Months.Add(firstMonth.AddMonths(i).ToString("MMM"));
        }

        // Counts how many of these dates are in each month.
        public void AddLine(string name, string color, IEnumerable<DateTime> dates)
        {
            var line = new ChartLine { Name = name, Color = color };
            for (int i = 0; i < 6; i++)
            {
                var month = firstMonth.AddMonths(i);
                line.Values.Add(dates.Count(d => d.ToLocalTime().Year == month.Year && d.ToLocalTime().Month == month.Month));
            }
            Lines.Add(line);
        }
    }

    public class ChartLine
    {
        public string Name { get; set; } = "";
        public string Color { get; set; } = "";
        public List<int> Values { get; set; } = new();
    }
}

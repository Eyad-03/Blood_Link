using System.Globalization;
using BloodLink.Data;
using BloodLink.Models.Entities;

namespace BloodLink.Helpers
{
    // Small helpers that turn database values into the text that the pages show.
    public static class Format
    {
        // BloodType.APositive -> "A+"   (null -> "")
        public static string Blood(BloodType? type)
        {
            return type == null ? "" : BloodTypeConverter.ToText(type.Value);
        }

        // "A+" -> BloodType.APositive   ("Not sure" or anything unknown -> null)
        public static BloodType? ParseBlood(string? text)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;
            text = text.Trim().Replace("−", "-");   // the pages sometimes use the "−" sign
            string[] all = { "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-" };
            if (!all.Contains(text)) return null;
            return BloodTypeConverter.FromText(text);
        }

        // The blood types in the order of the hospital pages.
        public static readonly string[] BloodTypes = { "O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-" };

        // DateOnly -> "2026-10-10"
        public static string Date(DateOnly? date)
        {
            return date == null ? "" : date.Value.ToString("yyyy-MM-dd");
        }

        // TimeOnly -> "09:30"
        public static string Time(TimeOnly? time)
        {
            return time == null ? "" : time.Value.ToString("HH:mm");
        }

        // DateOnly -> "14 Dec 2026"   (null -> "—")
        public static string Day(DateOnly? date)
        {
            return date == null ? "—" : date.Value.ToString("dd MMM yyyy");
        }

        // DateOnly -> "Mon 14 Dec 2026"
        public static string ShortDay(DateOnly date)
        {
            return date.ToString("ddd d MMM yyyy");
        }

        // DateOnly -> "Monday 14 December"
        public static string LongDay(DateOnly date)
        {
            return date.ToString("dddd d MMMM");
        }

        // TimeOnly -> "9:30 AM"
        public static string Hour(TimeOnly? time)
        {
            return time == null ? "" : time.Value.ToString("h:mm tt");
        }

        // Units(1) -> "1 unit"   Units(3) -> "3 units"
        public static string Units(int count)
        {
            return count == 1 ? "1 unit" : count + " units";
        }

        public static DateOnly? ParseDate(string? text)
        {
            if (DateOnly.TryParse(text, CultureInfo.InvariantCulture, out var d)) return d;
            return null;
        }

        public static TimeOnly? ParseTime(string? text)
        {
            if (TimeOnly.TryParse(text, CultureInfo.InvariantCulture, out var t)) return t;
            return null;
        }

        // DateTime (UTC) -> ISO text the browser understands: "2026-10-10T10:42:00.000Z"
        public static string Iso(DateTime? value)
        {
            if (value == null) return "";
            return DateTime.SpecifyKind(value.Value, DateTimeKind.Utc).ToString("o");
        }

        // "Lina Khalil" -> "LK"     "Dr. Rana Khatib" -> "RK"
        public static string Initials(string name)
        {
            if (name.StartsWith("Dr. ")) name = name[4..];
            var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return "?";
            string result = parts[0][0].ToString();
            if (parts.Length > 1) result += parts[^1][0];
            return result.ToUpper();
        }

        // "Today, 10:42 AM" / "Yesterday, 4:15 PM" / "Oct 7, 2026"
        public static string Friendly(DateTime utc)
        {
            var local = DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToLocalTime();
            var en = CultureInfo.GetCultureInfo("en-US");
            if (local.Date == DateTime.Now.Date) return "Today, " + local.ToString("h:mm tt", en);
            if (local.Date == DateTime.Now.Date.AddDays(-1)) return "Yesterday, " + local.ToString("h:mm tt", en);
            return local.ToString("MMM d, yyyy", en);
        }

        // A time that can be in the future:  "Today, 6:00 PM" / "Tomorrow, 9:30 AM" / "26 Dec, 6:00 PM"
        public static string When(DateTime utc)
        {
            var local = DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToLocalTime();
            string time = local.ToString("h:mm tt");
            if (local.Date == DateTime.Today) return "Today, " + time;
            if (local.Date == DateTime.Today.AddDays(1)) return "Tomorrow, " + time;
            return local.ToString("d MMM") + ", " + time;
        }

        // DateTime (UTC) -> "14 Dec 2026"
        public static string Day(DateTime utc)
        {
            return Day(DateOnly.FromDateTime(DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToLocalTime()));
        }

        // How long ago:  "just now" / "5m ago" / "3h ago" / "4d ago" / "14 Nov 2026"   (null -> "—")
        public static string Ago(DateTime? utc)
        {
            if (utc == null) return "—";
            var time = DateTime.UtcNow - utc.Value;
            if (time.TotalMinutes < 1) return "just now";
            if (time.TotalHours < 1) return (int)time.TotalMinutes + "m ago";
            if (time.TotalDays < 1) return (int)time.TotalHours + "h ago";
            if (time.TotalDays < 30) return (int)time.TotalDays + "d ago";
            return Day(utc.Value);
        }

        // "today" / "tomorrow" / "in 5 days" / "3 days ago"
        public static string DaysLeft(DateOnly date)
        {
            int days = date.DayNumber - DateOnly.FromDateTime(DateTime.Now).DayNumber;
            if (days == 0) return "today";
            if (days == 1) return "tomorrow";
            return days > 0 ? $"in {days} days" : $"{-days} days ago";
        }

        // 1250.5 -> "1,250.5 JOD"
        public static string Money(decimal amount)
        {
            return amount.ToString("#,0.##") + " JOD";
        }

        // OrganizationType.BloodDonationCenter -> "Blood donation center"
        public static string OrgType(OrganizationType type)
        {
            if (type == OrganizationType.BloodDonationCenter) return "Blood donation center";
            if (type == OrganizationType.MedicalCenter) return "Medical center";
            return "Hospital";
        }

        // Rough distance in km between two map points (Haversine formula).
        public static double DistanceKm(double lat1, double lng1, double lat2, double lng2)
        {
            double R = 6371;
            double dLat = (lat2 - lat1) * Math.PI / 180;
            double dLng = (lng2 - lng1) * Math.PI / 180;
            double a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                       Math.Cos(lat1 * Math.PI / 180) * Math.Cos(lat2 * Math.PI / 180) *
                       Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
            return Math.Round(R * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a)), 1);
        }

        // Where is this user on the map?
        //   1. the exact point, if the donor chose to share it
        //   2. otherwise the centre of the user's city
        //   3. otherwise null (we don't know)
        public static (double Lat, double Lng)? PointOf(User user)
        {
            if (user.ShareLocation && user.Latitude != null && user.Longitude != null)
                return (user.Latitude.Value, user.Longitude.Value);
            if (user.City != null && Cities.ContainsKey(user.City))
                return Cities[user.City];
            return null;
        }

        // Distance between two users in km (null when one location is unknown).
        public static double? DistanceBetween(User a, User b)
        {
            var p1 = PointOf(a);
            var p2 = PointOf(b);
            if (p1 == null || p2 == null) return null;
            return DistanceKm(p1.Value.Lat, p1.Value.Lng, p2.Value.Lat, p2.Value.Lng);
        }

        // Centre of each city, used when a user has no exact location on the map.
        public static readonly Dictionary<string, (double Lat, double Lng)> Cities = new()
        {
            ["Irbid"] = (32.5556, 35.8500),
            ["Amman"] = (31.9539, 35.9106),
            ["Zarqa"] = (32.0728, 36.0880),
            ["Aqaba"] = (29.5321, 35.0063),
            ["Salt"] = (32.0392, 35.7272),
            ["Madaba"] = (31.7160, 35.7939),
            ["Jerash"] = (32.2747, 35.8961),
            ["Ajloun"] = (32.3326, 35.7517),
            ["Mafraq"] = (32.3434, 36.2080),
            ["Karak"] = (31.1853, 35.7048),
            ["Tafilah"] = (30.8375, 35.6044),
            ["Ma'an"] = (30.1962, 35.7341)
        };
    }
}

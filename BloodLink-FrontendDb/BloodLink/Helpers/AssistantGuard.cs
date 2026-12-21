using System.Text.RegularExpressions;

namespace BloodLink.Helpers
{
    // A simple safety check that runs BEFORE the AI model, only for hospital users.
    //
    // Why? The tools already limit the data to the user's own hospital, so nothing leaks.
    // But a small model could still answer a question like "O- units at Jerash hospital?"
    // with OUR OWN numbers and call them "Jerash". To stop this, we refuse such questions
    // here with a fixed text, and the model never sees them.
    //
    // It refuses two kinds of questions:
    //   1. whole-site questions (all users, site revenue, admin log ...)
    //   2. questions about another hospital (by its name, or "hospital + its city")
    public static class AssistantGuard
    {
        // Arabic names of the cities (the city names in the database are English).
        private static readonly Dictionary<string, string> ArabicCity = new()
        {
            ["Irbid"] = "اربد", ["Amman"] = "عمان", ["Zarqa"] = "الزرقاء", ["Aqaba"] = "العقبة",
            ["Salt"] = "السلط", ["Madaba"] = "مادبا", ["Jerash"] = "جرش", ["Ajloun"] = "عجلون",
            ["Mafraq"] = "المفرق", ["Karak"] = "الكرك", ["Tafilah"] = "الطفيلة", ["Maan"] = "معان"
        };

        // Questions about the whole site. (Text is normalized first: no accents, أ/إ/آ → ا.)
        private static readonly Regex SiteWide = new(
            @"((بكل|كل|جميع|عموم|اجمالي).{0,12}(الموقع|المستخدمين|المستشفيات))|(ايرادات|عمولة|مدفوعات الموقع|سجل (الادمن|الاجراءات)|مين غير)" +
            @"|(\b(whole|entire) site\b|\bwebsite\b|\ball (users|hospitals)\b|\bsite[- ]wide\b|\brevenue\b|\bcommission\b|\badmin (log|actions)\b|\bactivity log\b|\baudit\b)",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // Words that say "a hospital / a center" (used together with a city name).
        private const string PlaceWordPattern = @"(?:مستشفي|مركز|عياده|hospital|center|centre|clinic)";

        // Remove Arabic accents and unify letters, so "غيّر" = "غير" and "أربد" = "اربد".
        public static string Normalize(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new System.Text.StringBuilder();
            foreach (char c in s.ToLowerInvariant())
            {
                if (c >= '\u064B' && c <= '\u065F') continue;   // accents (shadda, fatha ...)
                if (c == 'أ' || c == 'إ' || c == 'آ') sb.Append('ا');
                else if (c == 'ى') sb.Append('ي');
                else if (c == 'ة') sb.Append('ه');
                else sb.Append(c);
            }
            return sb.ToString();
        }

        // True when the question is about the whole site or another hospital.
        // myCity / myName = the user's hospital. others = the other institutions (name, city).
        public static bool IsOutOfScope(string question, string myName, string myCity, IEnumerable<(string Name, string City)> others)
        {
            string q = Normalize(question);
            if (q == "") return false;
            if (SiteWide.IsMatch(q)) return true;

            foreach (var (name, _) in others)
            {
                string n = Normalize(name);
                if (n.Length >= 4 && n != Normalize(myName) && q.Contains(n)) return true;   // the full name of another hospital
            }

            // "hospital + city", e.g. "مستشفى جرش" / "Jerash hospital" (any city except the user's own).
            // The words must be next to each other, so "لمستشفاي بعمان" (my hospital, donors in Amman) is NOT refused.
            foreach (var (en, ar) in ArabicCity)
            {
                if (string.Equals(en, myCity, StringComparison.OrdinalIgnoreCase)) continue;
                string city = "(?:" + Regex.Escape(en.ToLowerInvariant()) + "|" + Regex.Escape(Normalize(ar)) + ")";
                if (Regex.IsMatch(q, PlaceWordPattern + @"\s+(?:في\s+|ب|in\s+)?" + city) || Regex.IsMatch(q, city + @"\s+" + PlaceWordPattern))
                    return true;
            }
            return false;
        }

        // The fixed answer, in the language of the question.
        public static string Refusal(string question, string myName)
        {
            bool arabic = Regex.IsMatch(question ?? "", @"\p{IsArabic}");
            return arabic
                ? $"أقدر أعرض بيانات {myName} فقط. ما بقدر أعرض بيانات مستشفيات ثانية أو أرقام الموقع كامل. اسألني عن مخزونك أو مواعيدك أو طلباتك أو تبرعاتك."
                : $"I can only show the data of {myName}. I cannot show other hospitals or whole-site numbers. Ask me about your stock, appointments, requests or donations.";
        }
    }
}

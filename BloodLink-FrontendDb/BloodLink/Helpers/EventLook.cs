namespace BloodLink.Helpers
{
    // The colours and the drawing of every event type in the page /Home/Ads.
    public record EventLook(string Color, string DarkColor, string Drawing)
    {
        // For the attribute style="...". ads.css uses --c and --c2.
        public string Style => $"--c:{Color};--c2:{DarkColor}";

        public static EventLook For(string category)
        {
            return category switch
            {
                "Free consultation day" => new("#13805a", "#0b5a45", "M6 3H4v6a5 5 0 0 0 10 0V3h-2M9 14v2a5 5 0 0 0 10 0v-2M19 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"),            // stethoscope
                "Health screening" => new("#2f63b8", "#1d3f86", "M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20zM4.5 12H9l1.5-3 2.5 5 1.3-2h5"),   // heart
                "Discounted service" => new("#b8560b", "#833806", "M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8zM7.5 8.8a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z"),                           // price tag
                "Awareness campaign" => new("#6b41b0", "#45297a", "M3 10v4a1 1 0 0 0 1 1h3l7 4V5L7 9H4a1 1 0 0 0-1 1zM17.5 8.5a5 5 0 0 1 0 7"),                                      // megaphone
                "New service / clinic" => new("#0d6f7e", "#0a4651", "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"),                                                    // star
                _ => new("#c81f3d", "#7d0f28", "M12 3s-6.5 6.8-6.5 11.3a6.5 6.5 0 0 0 13 0C18.5 9.8 12 3 12 3zM9 14.5a3 3 0 0 0 3 3")                                                 // blood drop
            };
        }
    }
}

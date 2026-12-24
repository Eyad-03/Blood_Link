namespace BloodLink.Models.ViewModels
{
    // One line of the bell list. (notifications.js reads it as JSON: id, icon, tone, title, text, time, href)
    public class NotificationItem
    {
        public string Id { get; set; } = "";       // the browser remembers it, to know what was already seen
        public string Icon { get; set; } = "";
        public string Tone { get; set; } = "";     // the colour: red | amber | green | blue
        public string Title { get; set; } = "";
        public string Text { get; set; } = "";
        public string? Time { get; set; }
        public string Href { get; set; } = "";     // the page that opens when it is pressed
    }
}

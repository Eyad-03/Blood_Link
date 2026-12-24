namespace BloodLink.Models.ViewModels
{
    // The payment window (Views/Shared/_PayWindow.cshtml). It is used for ads and for hall bookings.
    public class PayWindowViewModel
    {
        public string Title { get; set; } = "";         // "Pay to publish your ad"
        public string Item { get; set; } = "";          // the ad title or the hall name
        public string ItemInfo { get; set; } = "";
        public string Total { get; set; } = "";         // "58.00 JOD"
        public string PayUrl { get; set; } = "";        // the action that takes the money (PaymentsController)
        public string CloseUrl { get; set; } = "";      // the page behind the window
        public string Terms { get; set; } = "";         // the text next to the tick box
        public string TermsError { get; set; } = "";    // shown when the box is not ticked

        // Only for halls: how the price is split
        public decimal HallSharePercent { get; set; }   // 0 = don't show it
        public string HallShare { get; set; } = "";
        public string PlatformFee { get; set; } = "";

        // The page after a successful payment
        public string SuccessTitle { get; set; } = "";
        public string SuccessText { get; set; } = "";
        public string Receipt { get; set; } = "";
        public string? PublicLink { get; set; }         // only for ads: "View on public page"
    }
}

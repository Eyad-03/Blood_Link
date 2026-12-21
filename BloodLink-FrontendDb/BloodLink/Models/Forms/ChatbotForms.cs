namespace BloodLink.Models.Forms
{
    // The conversation sent by chatbot.js (the newest message is last).
    public class ChatbotForm
    {
        public List<ChatbotMessage> Messages { get; set; } = new();
    }

    public class ChatbotMessage
    {
        public string Role { get; set; } = "user";   // user | assistant
        public string Content { get; set; } = "";
    }

    // The "Confirm" button of an action card sends back the signed token.
    public class AssistantConfirmForm
    {
        public string Token { get; set; } = "";
    }
}

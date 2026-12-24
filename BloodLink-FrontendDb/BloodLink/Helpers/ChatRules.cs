using BloodLink.Data;

namespace BloodLink.Helpers
{
    public static class ChatRules
    {
        // New messages in my chats:  { 12: 3, 15: 1 }  → request id : number of new messages
        // Used by the chat badges (ChatController) and by the bell (NotificationsController).
        public static Dictionary<int, int> UnreadCounts(BloodLinkDbContext db, int userId)
        {
            var myRequestIds = db.BloodRequests
                .Where(r => r.DonorId == userId || r.RecipientId == userId)
                .Select(r => r.Id)
                .ToList();

            var result = new Dictionary<int, int>();
            foreach (int requestId in myRequestIds)
            {
                var state = db.ChatReadStates.FirstOrDefault(s => s.BloodRequestId == requestId && s.UserId == userId);
                DateTime lastRead = state == null ? DateTime.MinValue : state.LastReadAt;

                int count = db.ChatMessages.Count(m => m.BloodRequestId == requestId
                    && m.SenderId != null && m.SenderId != userId && m.SentAt > lastRead);

                if (count > 0) result[requestId] = count;
            }
            return result;
        }
    }
}

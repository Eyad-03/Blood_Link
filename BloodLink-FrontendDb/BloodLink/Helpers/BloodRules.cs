namespace BloodLink.Helpers
{
    // Which blood type can give to which patient (red cells).
    public static class BloodRules
    {
        // CanGive("O-", "A+") → true      CanGive("A+", "O+") → false
        public static bool CanGive(string donor, string patient)
        {
            // 1. Every letter of the donor must exist in the patient (O has no letters, so it fits everyone).
            string letters = donor.Replace("O", "").TrimEnd('+', '-');
            foreach (char letter in letters)
                if (!patient.Contains(letter)) return false;

            // 2. A positive donor can give only to a positive patient.
            return donor.EndsWith("-") || patient.EndsWith("+");
        }
    }
}

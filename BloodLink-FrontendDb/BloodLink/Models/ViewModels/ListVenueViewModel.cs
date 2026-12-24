using System.ComponentModel.DataAnnotations;

namespace BloodLink.Models.ViewModels
{
    // The form "List your venue" (Views/Hall/List.cshtml).
    public class ListVenueViewModel
    {
        // ---- 1. The venue ----
        [Required(ErrorMessage = "Please enter the venue name.")]
        [StringLength(150)]
        public string Name { get; set; } = "";

        [Required(ErrorMessage = "Please enter the entity that owns the venue.")]
        [StringLength(150)]
        public string OwnerName { get; set; } = "";

        [Required(ErrorMessage = "Please select the entity type.")]
        [StringLength(60)]
        public string EntityType { get; set; } = "";

        [Required(ErrorMessage = "Please select the governorate.")]
        [StringLength(60)]
        public string Governorate { get; set; } = "";

        [Required(ErrorMessage = "Please enter the address of the venue.")]
        [StringLength(200)]
        public string Location { get; set; } = "";

        [Required(ErrorMessage = "Capacity must be between 10 and 10,000 people.")]
        [Range(10, 10000, ErrorMessage = "Capacity must be between 10 and 10,000 people.")]
        public int? Capacity { get; set; }

        [Required(ErrorMessage = "Please enter a valid price.")]
        [Range(0, 100000, ErrorMessage = "Please enter a valid price.")]
        public decimal? Price { get; set; }

        public List<string> Events { get; set; } = new();      // the checked boxes: Conference, Workshop...
        public List<string> Features { get; set; } = new();    // Sound system, Wi-Fi...

        [Required(ErrorMessage = "Please describe the venue.")]
        [StringLength(1000)]
        public string Description { get; set; } = "";

        // ---- 2. The contact person ----
        [Required(ErrorMessage = "Please enter the name of the contact person.")]
        [StringLength(100)]
        public string ContactName { get; set; } = "";

        [StringLength(100)]
        public string? ContactRole { get; set; }

        [Required(ErrorMessage = "Please enter a valid email address.")]
        [EmailAddress(ErrorMessage = "Please enter a valid email address.")]
        [StringLength(256)]
        public string Email { get; set; } = "";

        [Required(ErrorMessage = "The phone number must look like 07XXXXXXXX.")]
        [RegularExpression("07[0-9]{8}", ErrorMessage = "The phone number must look like 07XXXXXXXX.")]
        public string Phone { get; set; } = "";

        // ---- 3. The bank account that receives the hall's part of every booking ----
        [Required(ErrorMessage = "Please enter the account holder name.")]
        [StringLength(100)]
        public string BankAccountHolder { get; set; } = "";

        [Required(ErrorMessage = "Please select the bank.")]
        [StringLength(100)]
        public string BankName { get; set; } = "";

        // 2 letters (the country), 2 numbers, then letters and numbers. Spaces are allowed: "JO94 CBJO 0010 ..."
        // The check digits of the bank are not tested, so made-up IBANs can be used while testing.
        [Required(ErrorMessage = IbanError)]
        [RegularExpression("[A-Za-z]{2}[0-9]{2}( ?[0-9A-Za-z]){11,30}", ErrorMessage = IbanError)]
        public string Iban { get; set; } = "";

        [RegularExpression("[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?", ErrorMessage = "The SWIFT / BIC code is not valid (8 or 11 letters and numbers).")]
        public string? SwiftCode { get; set; }

        // ---- 4. The photo and the documents ----
        [Required(ErrorMessage = "Please add a photo of the venue.")]
        public IFormFile? Photo { get; set; }

        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Ownership { get; set; }

        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Registration { get; set; }

        [Required(ErrorMessage = "Please attach this document.")]
        public IFormFile? Safety { get; set; }

        public IFormFile? FloorPlan { get; set; }   // optional

        private const string IbanError = "This IBAN is not valid. It starts with 2 letters and 2 numbers (e.g. JO94 CBJO 0010 ...) and has 15 to 34 characters.";

        // ---- The lists of the page ----
        public static readonly string[] EntityTypes = { "University", "Community center", "Government institution", "Private institution" };
        public static readonly string[] Governorates = { "Amman", "Irbid", "Zarqa", "Aqaba", "Balqa", "Jerash", "Madaba", "Karak", "Mafraq", "Ajloun", "Ma'an", "Tafilah" };
        public static readonly string[] AllEvents = { "Conference", "Initiative", "Workshop", "Training" };
        public static readonly string[] AllFeatures = { "Presentation screen", "Sound system", "Wi-Fi", "Air conditioning", "Parking", "Stage", "Wheelchair access", "Catering area" };
        public static readonly string[] Banks =
        {
            "Arab Bank", "Housing Bank", "Jordan Islamic Bank", "Bank of Jordan", "Cairo Amman Bank", "Jordan Kuwait Bank", "Capital Bank",
            "Etihad Bank", "Jordan Ahli Bank", "Arab Jordan Investment Bank", "Safwa Islamic Bank", "Jordan Commercial Bank", "Other"
        };
    }
}

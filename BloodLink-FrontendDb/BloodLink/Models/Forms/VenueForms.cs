namespace BloodLink.Models.Forms
{
    // "List your venue" form on the Hall page (hall.js).
    // Sent as multipart/form-data because it carries a photo and documents.
    public class VenueRequestForm
    {
        // The venue
        public string Name { get; set; } = "";
        public string OwnerName { get; set; } = "";
        public string EntityType { get; set; } = "";
        public string Governorate { get; set; } = "";
        public string Location { get; set; } = "";
        public int Capacity { get; set; }
        public decimal Price { get; set; }
        public List<string> Events { get; set; } = new();     // Conference, Workshop, …
        public List<string> Features { get; set; } = new();   // Projector, Wi-Fi, …
        public string? Description { get; set; }

        // The contact person
        public string ContactName { get; set; } = "";
        public string? ContactRole { get; set; }
        public string Email { get; set; } = "";
        public string Phone { get; set; } = "";

        // The cover photo of the hall (shown on the site after approval)
        public IFormFile? Photo { get; set; }

        // The documents: Files[0] goes with Labels[0], Files[1] with Labels[1], ...
        public List<IFormFile> Files { get; set; } = new();
        public List<string> Labels { get; set; } = new();
    }
}

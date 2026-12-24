namespace BloodLink.Helpers
{
    // Where uploaded files are saved: <project>/App_Data/uploads/...
    // App_Data is NOT inside wwwroot, so nobody can open the files with a link.
    // DocumentsController sends them back, after it checks who is asking.
    public static class UploadStorage
    {
        public const long MaxBytes = 10 * 1024 * 1024;   // 10 MB

        // Allowed file types and the content type the browser needs to open them.
        public static readonly Dictionary<string, string> AllowedTypes = new()
        {
            [".pdf"] = "application/pdf",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png"
        };

        // The photo of a hall.
        public static readonly Dictionary<string, string> PhotoTypes = new()
        {
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png",
            [".webp"] = "image/webp"
        };

        // Hall booking documents may also be Word files (the "Event plan").
        public static readonly Dictionary<string, string> HallBookingTypes = new(AllowedTypes)
        {
            [".doc"] = "application/msword",
            [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        };

        // "Report an issue" attachments: screenshots, PDF, Word and short videos.
        public static readonly Dictionary<string, string> ReportTypes = new(HallBookingTypes)
        {
            [".gif"] = "image/gif",
            [".webp"] = "image/webp",
            [".mp4"] = "video/mp4"
        };

        public static string Root(IWebHostEnvironment env)
        {
            return Path.Combine(env.ContentRootPath, "App_Data", "uploads");
        }

        // "org-5/doc-12.pdf" → full path on the disk
        public static string FullPath(IWebHostEnvironment env, string relativePath)
        {
            return Path.Combine(Root(env), relativePath);
        }

        // "../my letter?.pdf" → "my letter_.pdf"  (no folders, no strange characters)
        public static string SafeFileName(string name)
        {
            name = Path.GetFileName(name);
            foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            return name.Length > 100 ? name.Substring(name.Length - 100) : name;
        }

        // Is something wrong with this file? Returns the message, or null when the file is good.
        public static string? Problem(IFormFile file, Dictionary<string, string> allowedTypes)
        {
            if (file.Length == 0) return "The file is empty.";
            if (file.Length > MaxBytes) return "The file is larger than 10 MB.";
            if (!allowedTypes.ContainsKey(Path.GetExtension(file.FileName).ToLower())) return "This type of file is not allowed.";
            return null;
        }

        // Saves a file, for example in "hall-7/12/letter.pdf" (and creates the folders).
        public static async Task Save(IWebHostEnvironment env, IFormFile file, string relativePath)
        {
            string fullPath = FullPath(env, relativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
            using var stream = new FileStream(fullPath, FileMode.Create);
            await file.CopyToAsync(stream);
        }

        // 1536000 → "1.5 MB"
        public static string SizeText(long? bytes)
        {
            if (bytes == null) return "";
            if (bytes < 1024 * 1024) return Math.Max(1, bytes.Value / 1024) + " KB";
            return Math.Round(bytes.Value / 1024.0 / 1024.0, 1) + " MB";
        }
    }
}

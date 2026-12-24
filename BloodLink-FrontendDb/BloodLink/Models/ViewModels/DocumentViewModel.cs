using BloodLink.Helpers;

namespace BloodLink.Models.ViewModels
{
    // The window that shows an uploaded file (Views/Shared/_DocumentWindow.cshtml).
    public class DocumentViewModel
    {
        public string Title { get; set; } = "";
        public string FileName { get; set; } = "";
        public string From { get; set; } = "";      // who sent it
        public string Url { get; set; } = "";       // DocumentsController sends the file
        public bool Exists { get; set; }            // old requests only saved the name of the file

        // How the browser can show it: image | video | pdf | other
        public string Kind
        {
            get
            {
                string type = UploadStorage.ReportTypes.GetValueOrDefault(Path.GetExtension(FileName).ToLower(), "");
                if (type.StartsWith("image/")) return "image";
                if (type.StartsWith("video/")) return "video";
                return type == "application/pdf" ? "pdf" : "other";
            }
        }
    }
}

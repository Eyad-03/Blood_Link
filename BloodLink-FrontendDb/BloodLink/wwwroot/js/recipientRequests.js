/* =====================================================================
   BloodLink — My requests (/Recipient/Requests)
   The page is made by the server (RecipientController → Requests).
   Here is only the "Contact donor" window: open, close and copy.
   ===================================================================== */
const contactModal = document.getElementById("contactModal");   // only when the donor accepted

if (contactModal) {
    const show = open => {
        contactModal.classList.toggle("hidden", !open);
        document.body.style.overflow = open ? "hidden" : "";
    };
    document.querySelector("[data-contact]").addEventListener("click", () => show(true));
    contactModal.addEventListener("click", e => { if (e.target === contactModal || e.target.closest("[data-close]")) show(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") show(false); });

    // "Copy" buttons: the text is in data-copy
    contactModal.querySelectorAll("[data-copy]").forEach(button => button.addEventListener("click", async () => {
        await navigator.clipboard.writeText(button.dataset.copy);
        const toast = document.getElementById("toast");
        toast.textContent = "Copied to clipboard.";
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 3000);
    }));
}

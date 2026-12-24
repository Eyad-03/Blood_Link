/* =====================================================================
   BloodLink — two small helpers for the MVC pages
   1. The message (_Message.cshtml) disappears after 4 seconds.
   2. A filter or a button loads the same page again. We remember how far
      the user scrolled, so the page does not jump to the top.
   ===================================================================== */
(function () {
  // ---------- 1. The message ----------
  const toast = document.getElementById("toast");
  if (toast) setTimeout(() => toast.classList.remove("show"), 4000);

  // ---------- 2. Stay in the same place ----------
  const KEY = "bloodlinkScroll";
  // "/Recipient/Requests" and "/Recipient/Requests/5" are the same page
  const pageOf = (path) => path.split("/").slice(0, 3).join("/");
  const here = pageOf(location.pathname);

  const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
  sessionStorage.removeItem(KEY);
  if (saved && saved.page === here) {
    document.documentElement.classList.add("same-page");   // the CSS does not play the entry animations again
    window.scrollTo({ top: saved.top, behavior: "instant" });
  }

  const remember = () => sessionStorage.setItem(KEY, JSON.stringify({ page: here, top: window.scrollY }));
  document.addEventListener("submit", (e) => { if (!e.defaultPrevented && !e.target.dataset.top) remember(); });
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (link && pageOf(link.pathname) === here && !link.dataset.top) remember();
  });
})();

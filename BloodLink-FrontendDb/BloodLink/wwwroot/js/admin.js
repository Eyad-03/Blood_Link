/* =====================================================================
   BloodLink — admin pages (loaded by Views/Shared/_AdminLayout.cshtml)
   The lists, the windows and the buttons are normal MVC. This file only has:
     1. the bell: opens and closes its list
     2. the reports page on the phone: goes down to the open report
   ===================================================================== */

// ---------- 1. The bell ----------
const bell = document.getElementById("notificationButton");
const bellList = document.getElementById("notifMenu");

function openBell(open) {
  bellList.hidden = !open;
  bell.setAttribute("aria-expanded", open);
}
bell.addEventListener("click", () => openBell(bellList.hidden));
document.addEventListener("click", (e) => { if (!e.target.closest(".notif-wrap")) openBell(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") openBell(false); });

// ---------- 2. Reports on the phone ----------
// The report is under the list there, so pressing a report scrolls to it.
const report = document.getElementById("reportDetail");
if (report && innerWidth < 980 && location.search.includes("open=")) report.scrollIntoView();

/* =====================================================================
   BloodLink — small things that every page of the 3 dashboards needs
   (loaded by _HospitalLayout, _AdminLayout and _ConferenceLayout).
   The data and the buttons are normal MVC: links, forms and controllers.
   This file only makes the page nicer:
     1. the menu button on the phone      4. numbers that count up
     2. the windows (dialogs)             5. ripple, glow and blood drops
     3. heartbeat line, clock, loader
   ===================================================================== */
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;   // the visitor doesn't want animations

// ---------- 1. The menu button (phone) ----------
const sidebar = document.getElementById("sidebar");
const menuButton = document.getElementById("menuButton");

function openMenu(open) {
  sidebar.classList.toggle("open", open);
  menuButton.setAttribute("aria-expanded", open);
}
menuButton.addEventListener("click", () => openMenu(!sidebar.classList.contains("open")));
document.addEventListener("click", (e) => {
  if (!sidebar.contains(e.target) && !menuButton.contains(e.target)) openMenu(false);
});

// ---------- 2. The windows ----------
// The controller decides which window is in the page, for example /HospitalAppointments?open=5.
// <dialog data-open> opens when the page loads. The × is [data-close]: a link to the page
// without the window, or a button that only hides it.
document.querySelectorAll("dialog").forEach((dialog) => {
  if (dialog.dataset.open !== undefined) dialog.showModal();

  const close = () => dialog.querySelector("[data-close]")?.click();
  dialog.querySelectorAll("button[data-close]").forEach((b) => b.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("mousedown", (e) => { if (e.target === dialog) close(); });   // press outside the window
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); close(); });          // the Esc key
});

// An open window covers the page, so put the message inside it.
const openWindow = document.querySelector("dialog[open]");
if (openWindow) openWindow.append(document.getElementById("toast"));

// Show the name of the chosen file instead of "Choose file" (booking form).
document.querySelectorAll(".hbv-upload input").forEach((input) => input.addEventListener("change", () => {
  const label = input.closest(".hbv-upload");
  label.classList.toggle("has-file", input.files.length > 0);
  label.querySelector("em").textContent = input.files[0]?.name || "Choose file";
}));

// ---------- 3. Heartbeat line, clock and loader (Overview) ----------
// Draws a heartbeat line as wide as the picture.
function heartbeatPath(width, height, beats) {
  const middle = height * 0.55, step = width / beats;
  let d = `M0 ${middle}`;
  for (let i = 0; i < beats; i++) {
    const x = i * step, u = step / 20;
    d += ` L${x + u * 5} ${middle} Q${x + u * 6} ${middle - height * 0.12} ${x + u * 7} ${middle}`
       + ` L${x + u * 8} ${middle} L${x + u * 8.6} ${middle + height * 0.12} L${x + u * 9.4} ${height * 0.06}`
       + ` L${x + u * 10.3} ${height * 0.94} L${x + u * 11} ${middle} L${x + u * 12.5} ${middle}`
       + ` Q${x + u * 14} ${middle - height * 0.2} ${x + u * 15.5} ${middle} L${x + step} ${middle}`;
  }
  return d;
}
document.querySelectorAll("svg.ecg").forEach((svg) => {
  const box = svg.viewBox.baseVal;
  svg.querySelectorAll("path").forEach((path) => {
    path.setAttribute("d", heartbeatPath(box.width, box.height, Number(svg.dataset.cycles) || 3));
    path.setAttribute("pathLength", "1000");
  });
});

const clock = document.getElementById("liveClock");
if (clock) {
  const tick = () => { clock.textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  tick();
  setInterval(tick, 15000);
}

const loader = document.getElementById("pageLoader");
if (loader) {
  setTimeout(() => loader.classList.add("done"), reduceMotion ? 0 : 1200);
  setTimeout(() => loader.remove(), 2000);
}

// The × of the yellow alert hides it until the page loads again.
document.getElementById("dismissAlert")?.addEventListener("click", (e) => e.target.closest(".alert-banner").remove());

// ---------- 4. Numbers that count up from 0 ----------
// Not after a filter: "same-page" is written by page.js when the same page loads again.
if (!reduceMotion && !document.documentElement.classList.contains("same-page")) {
  document.querySelectorAll(".metric-value, .donut-center strong").forEach((box) => {
    const text = box.firstChild;                                   // only the number, not <small>units</small>
    const target = Number(text.textContent.replace(/,/g, ""));
    if (!target) return;
    const start = performance.now();
    requestAnimationFrame(function frame(now) {
      const part = Math.min(1, Math.max(0, now - start) / 1200);   // 0 → 1 in 1.2 seconds
      text.textContent = Math.round(target * (1 - (1 - part) ** 4)).toLocaleString("en-US") + " ";
      if (part < 1) requestAnimationFrame(frame);
    });
  });
}

// ---------- 5. Ripple, glow and blood drops ----------
document.addEventListener("pointerdown", (e) => {
  const button = e.target.closest(".primary-button, .full-button, .record-action, .donor-action, .icon-button");
  if (!button || reduceMotion) return;
  const box = button.getBoundingClientRect(), size = Math.max(box.width, box.height) * 2.2;
  const ripple = document.createElement("span");
  ripple.className = "ripple";
  ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - box.left - size / 2}px;top:${e.clientY - box.top - size / 2}px`;
  button.append(ripple);
  ripple.addEventListener("animationend", () => ripple.remove());
});

document.addEventListener("pointermove", (e) => {
  const card = e.target.closest?.(".metric-card, .panel:not(.table-panel)");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--mx", e.clientX - box.left + "px");
  card.style.setProperty("--my", e.clientY - box.top + "px");
}, { passive: true });

// Green drops after a successful action. The controller asks for them with ShowSuccess("...").
function celebrate() {
  if (reduceMotion) return;
  const page = document.querySelector("dialog[open]") || document.body;   // above the open window
  const x = innerWidth / 2, y = innerHeight / 2;
  for (let i = 0; i < 16; i++) {
    const angle = Math.PI * 2 * i / 16, distance = 60 + Math.random() * 70, size = 6 + Math.random() * 7;
    const drop = document.createElement("span");
    drop.className = "burst-drop";
    drop.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;--c:${i % 3 ? "#13895f" : "#5fd1a2"};`
      + `--tx:${Math.cos(angle) * distance}px;--ty:${Math.sin(angle) * distance + 20}px;--r:${angle * 57 + 45}deg`;
    page.append(drop);
    drop.addEventListener("animationend", () => drop.remove());
  }
}
if (document.body.dataset.celebrate) celebrate();

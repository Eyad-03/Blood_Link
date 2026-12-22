/* =====================================================================
   BloodLink — My appointments (donor side)
   Left: the visits of the chosen status. Right: the details of one visit.
   Data comes from the server (Controllers/AppointmentsController.cs):
     GET /api/appointments/mine, GET /api/facilities,
     PUT /api/appointments/{id}/cancel, POST /api/appointments/notified
   /Donor/MyAppointments?id=12 opens appointment 12 (used by the notifications).
   ===================================================================== */
const $ = id => document.getElementById(id);
Api.requireLogin(["Donor"]);
const WAIT_DAYS = 90;   // rest after a donation (the server uses the same rule)

let all = [];             // my appointments, newest request first
let facilities = [];      // only used for the address and opening hours
let filter = "Pending";   // the page always opens on "Awaiting approval"
let selectedId = "";      // the appointment shown on the right

/* status on the server → color class and text */
const STATUS = {
  Pending: ["pending", "Awaiting approval"],
  Approved: ["approved", "Confirmed"],
  Declined: ["declined", "Declined"],
  Completed: ["completed", "Completed"],
  Cancelled: ["cancelled", "Cancelled"]
};
const FILTERS = [...Object.keys(STATUS), "All"];

/* ---------- helpers ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = s => new Date(s + "T12:00:00");
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const shortDay = s => parseDay(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const longDay = s => parseDay(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const fmtTime = t => { if (!/^\d{2}:\d{2}$/.test(t || "")) return ""; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`; };
const daysUntil = s => Math.round((parseDay(s) - parseDay(ymd(new Date()))) / 86400000);
let toastTimer;
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3800); }

/* the time the center confirmed, or the one the donor asked for */
const dayOf = a => a.confirmedDate || a.requestedDate;
const timeOf = a => a.confirmedTime || a.requestedTime;
const shown = () => all.filter(a => filter === "All" || a.status === filter);

/* ---------- draw the page ---------- */
function render() {
  const list = shown();
  if (!list.some(a => a.id === selectedId)) selectedId = list[0]?.id || "";   // nothing chosen yet: take the first one

  $("filters").innerHTML = FILTERS.map(f => {
    const count = f === "All" ? all.length : all.filter(a => a.status === f).length;
    return `<button type="button" data-filter="${f}" aria-pressed="${f === filter}">${f === "All" ? "All" : STATUS[f][1]}<span>${count}</span></button>`;
  }).join("");

  $("myGrid").hidden = !list.length;
  $("myEmpty").hidden = !!list.length;
  if (!list.length) return renderEmpty();

  $("myList").innerHTML = list.map(a => {
    const [cls, label] = STATUS[a.status];
    return `<button type="button" class="my-item" data-open="${esc(a.id)}"${a.id === selectedId ? ' aria-current="true"' : ""}>
      <span><b>${esc(a.facilityName)}</b><small>${shortDay(dayOf(a))}, ${fmtTime(timeOf(a))}</small></span><span class="my-pill ${cls}">${label}</span></button>`;
  }).join("");
  $("myDetail").innerHTML = detail(list.find(a => a.id === selectedId));
}
function renderEmpty() {
  const none = !all.length;
  $("emptyTitle").textContent = none ? "No appointments yet" : filter === "Pending" ? "Nothing is awaiting approval" : `No ${STATUS[filter][1].toLowerCase()} appointments`;
  $("emptyText").textContent = none ? "Book your first donation. The center's reply will appear here." : "Choose another status above to see your other appointments.";
  $("showAll").hidden = none;
}

/* The drops: which stages did this appointment pass? Each one is [title, small text, "done" | "stop" | ""] */
function stages(a) {
  const sent = ["Request sent", `You asked for ${fmtTime(a.requestedTime)}`, "done"];
  const confirmed = ["Confirmed", `${shortDay(dayOf(a))}, ${fmtTime(timeOf(a))}`, "done"];
  if (a.status === "Pending") return [sent, ["Center is reviewing", "Waiting for its answer", ""], ["Confirmed", "", ""], ["Donated", "", ""]];
  if (a.status === "Approved") return [sent, ["Center reviewed", "Accepted", "done"], confirmed, ["Donated", "After your visit", ""]];
  if (a.status === "Completed") return [sent, ["Center reviewed", "Accepted", "done"], confirmed, ["Donated", "Thank you", "done"]];
  if (a.status === "Declined") return [sent, ["Declined", "By the center", "stop"]];
  return [sent, ...(a.confirmedDate ? [confirmed] : []), ["Cancelled", a.cancelledBy === "hospital" ? "By the center" : "By you", "stop"]];
}
const drop = state => `<svg viewBox="0 0 26 36" aria-hidden="true"><path class="shape" d="M13 2C10 9 2 15 2 23a11 11 0 0 0 22 0C24 15 16 9 13 2Z"/>${state === "done" ? '<path class="mark" d="m8 23 3.5 3.5L18 20"/>' : state === "stop" ? '<path class="mark" d="m9 19.5 8 8m0-8-8 8"/>' : ""}</svg>`;

/* Right side: everything about one appointment */
function detail(a) {
  const f = facilities.find(x => x.id === a.facilityId), left = daysUntil(dayOf(a));
  const head = { Pending: "Waiting for the center", Approved: "Confirmed appointment", Declined: "Declined request", Completed: "Donation completed", Cancelled: "Cancelled" }[a.status];
  const when = a.status !== "Approved" || left < 0 ? "" : left === 0 ? "Today" : left === 1 ? "Tomorrow" : `In ${left} days`;

  const rows = [];   // [label, text]
  if (a.status === "Pending") rows.push(["What's next", left < 0 ? "This day has passed without an answer. You can cancel the request and book a new time." : "The center will accept this time, suggest another one, or decline."]);
  if (a.hospitalNote) rows.push(["Note from the center", a.hospitalNote]);
  if (a.status === "Declined" || (a.status === "Cancelled" && a.cancelledBy === "hospital")) rows.push(["Reason from the center", a.declineReason || "No reason was given."]);
  if (a.status === "Completed") rows.push(["Next donation", `You can donate again from ${shortDay(addDays(dayOf(a), WAIT_DAYS))}`]);
  rows.push(["Place", [a.facilityName, a.facilityCity].filter(Boolean).join(", ") + (f ? `. Open ${fmtTime(f.open)} – ${fmtTime(f.close)}` : "")]);
  rows.push(["Health check", a.eligibility?.state === "review" ? "Sent for hospital review: " + a.eligibility.flags.join(", ") : "Looks eligible"]);
  if (a.notes) rows.push(["Your note", a.notes]);
  rows.push(["Request number", a.id]);

  const id = esc(a.id), place = encodeURIComponent(a.facilityId);
  const actions = {
    Pending: `<button type="button" class="my-btn" data-cancel="${id}">Cancel request</button>`,
    Approved: `<button type="button" class="my-btn main" data-cal="${id}">Add to calendar</button><button type="button" class="my-btn" data-cancel="${id}">Cancel appointment</button>`,
    Declined: `<a class="my-btn main" href="/Donor/Appointments?place=${place}">Book another time</a>`,
    Cancelled: `<a class="my-btn main" href="/Donor/Appointments?place=${place}">Book again</a>`
  }[a.status] || "";

  return `<header class="my-top ${STATUS[a.status][0]}"><div><p>${head}</p><h2>${longDay(dayOf(a))}, ${fmtTime(timeOf(a))}</h2><p>${esc([a.facilityName, a.facilityCity].filter(Boolean).join(", "))}</p></div>${when ? `<strong>${when}</strong>` : ""}</header>
    <ol class="my-stages">${stages(a).map(([title, text, state]) => `<li class="${state}">${drop(state)}<div><b>${title}</b><small>${text}</small></div></li>`).join("")}</ol>
    <dl class="my-rows">${rows.map(([label, text]) => `<div><dt>${label}</dt><dd>${esc(text)}</dd></div>`).join("")}</dl>
    ${actions ? `<div class="my-actions">${actions}</div>` : ""}`;
}

/* ---------- data ---------- */
async function load() {
  all = await Api.get("/api/appointments/mine");
  all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
/* Tell the donor once about an answer he has not seen yet */
function notifyChanges() {
  const fresh = all.filter(a => a.donorNotified === false && !(a.status === "Cancelled" && a.cancelledBy !== "hospital"));
  if (!fresh.length) return;
  const a = fresh[0], text = {
    Approved: `${a.facilityName} confirmed your appointment. You can find it under Confirmed.`,
    Declined: `${a.facilityName} couldn't accept your request. You can find the reason under Declined.`,
    Cancelled: `${a.facilityName} cancelled your appointment.`,
    Completed: "Thank you! Your donation was marked as completed."
  }[a.status];
  if (text) toast(text);
  Api.post("/api/appointments/notified").catch(() => { });
}
/* Download a calendar file (.ics) with a reminder two hours before */
function calendarLink(a) {
  const day = a.confirmedDate.replace(/-/g, ""), start = a.confirmedTime.replace(":", "");
  const [h, m] = a.confirmedTime.split(":").map(Number), x = h * 60 + m + 45, end = `${pad(Math.floor(x / 60) % 24)}${pad(x % 60)}`;
  const place = facilities.find(f => f.id === a.facilityId)?.address || a.facilityName;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BloodLink//Appointments//EN", "BEGIN:VEVENT", `UID:${a.id}@bloodlink`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, `DTSTART:${day}T${start}00`, `DTEND:${day}T${end}00`,
    `SUMMARY:Blood donation at ${a.facilityName}`, `LOCATION:${place.replace(/,/g, "\\,")}`, "DESCRIPTION:Bring a valid ID. Eat a meal and drink water beforehand.",
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Blood donation appointment", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `bloodlink-${a.id}.ics`; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ---------- events ---------- */
$("filters").addEventListener("click", e => {
  const b = e.target.closest("[data-filter]"); if (!b) return;
  filter = b.dataset.filter; selectedId = ""; render();
  $("filters").querySelector('[aria-pressed="true"]').focus();
});
$("showAll").addEventListener("click", () => { filter = "All"; render(); });
$("myList").addEventListener("click", e => {
  const b = e.target.closest("[data-open]"); if (!b) return;
  selectedId = b.dataset.open; render();
  $("myList").querySelector("[aria-current]").focus({ preventScroll: true });
  // on a phone the details are under the list, so go down to them
  if (matchMedia("(max-width:900px)").matches) $("myDetail").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("myDetail").addEventListener("click", async e => {
  const b = e.target.closest("[data-cal],[data-cancel]"); if (!b) return;
  const a = all.find(x => x.id === (b.dataset.cal || b.dataset.cancel)); if (!a) return;
  if (b.dataset.cal) { calendarLink(a); return toast("Calendar file downloaded. Open it to add the reminder."); }
  if (!confirm(`Cancel your ${a.status === "Approved" ? "appointment" : "request"} at ${a.facilityName}?`)) return;
  b.disabled = true;
  try {
    await Api.put(`/api/appointments/${encodeURIComponent(a.id)}/cancel`);
    await load(); render(); toast("Cancelled. You can find it under Cancelled.");
  } catch (err) { b.disabled = false; toast(err.message); }
});

/* ---------- start ---------- */
(async function init() {
  Api.get("/api/facilities").then(list => { facilities = list; if (all.length) render(); }).catch(() => { });
  try { await load(); }
  catch (err) {   // don't say "no appointments" when we simply could not load them
    $("myGrid").hidden = true; $("myEmpty").hidden = false; $("showAll").hidden = true;
    $("emptyTitle").textContent = "We couldn't load your appointments"; $("emptyText").textContent = err.message; return;
  }
  const wanted = all.find(a => a.id === new URLSearchParams(location.search).get("id"));
  if (wanted) { filter = wanted.status; selectedId = wanted.id; }
  render(); notifyChanges();
})();

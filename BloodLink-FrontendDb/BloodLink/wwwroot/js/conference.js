/* =====================================================================
   BloodLink — Conference supervisor dashboard (/Conference)

   The conference supervisor receives the hall booking requests and decides:
     approve  → the requester can pay
     reject   → the requester sees the reason
     complete → the booking is done (after payment / after the event)

   Data (Controllers/ConferencePanelController.cs):
     GET /api/conference/bookings        all booking requests
     GET /api/conference/halls           the halls
     PUT /api/conference/bookings/{id}   { action: approve | reject-booking | complete, note }

   New venues ("List your venue" on the Hall page):
     GET /api/conference/venue-requests       requests to add a hall
     PUT /api/conference/venue-requests/{id}  { action: approve | reject, note }
       approve → the hall is created and appears on the Hall page

   The admin console only SHOWS these bookings — it cannot change them.
   ===================================================================== */
const $ = id => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
Api.requireLogin(["ConferenceSupervisor"]);

/* ---------------- Small helpers ---------------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = v => { if (!v) return "—"; const d = new Date(v.length === 10 ? v + "T12:00:00" : v); return isNaN(d) ? esc(v) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const hoursSince = iso => (Date.now() - new Date(iso)) / 36e5;
function timeAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : fmtDate(iso);
}
// Days from today to the event ("in 3 days", "today", ...)
function daysUntil(dateText) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const days = Math.round((new Date(dateText + "T12:00:00") - today) / 864e5);
  return days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : `${-days} days ago`;
}
const initials = n => n.split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const AVATAR = [["#ef4562", "#9e0d28"], ["#f0a531", "#b76a06"], ["#4f8ae0", "#244f9e"], ["#34b07f", "#0b6a49"], ["#8a6be0", "#4b2fa0"], ["#ef6aa0", "#a3245b"]];
const avatar = (name, lg) => { const [a, b] = AVATAR[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length]; return `<span class="org-avatar${lg ? " lg" : ""}" style="--a1:${a};--a2:${b}">${esc(initials(name))}</span>`; };

const ICON = {
  booking: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  inbox: '<svg viewBox="0 0 24 24"><path d="M3 13l3-8h12l3 8v6a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M3 13h5l1 3h6l1-3h5"/></svg>',
  pay: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h4"/></svg>'
};

/* ---------------- Data from the server ---------------- */
let bookings = [];   // GET /api/conference/bookings
let halls = [];      // GET /api/conference/halls
let venueRequests = [];   // GET /api/conference/venue-requests

async function loadAll() {
  try {
    [bookings, halls, venueRequests] = await Promise.all([Api.get("/api/conference/bookings"), Api.get("/api/conference/halls"), Api.get("/api/conference/venue-requests")]);
  } catch (err) { toast(err.message); }
  renderAll();
  bell.refresh();   // update the red dot on the bell
}

/* ---------------- Status helpers ---------------- */
// [status, colour, icon, short text]
const STAGES = [
  ["Pending approval", "#f0a531", ICON.inbox, "Needs review"],
  ["Approved", "#13895f", ICON.check, "Awaiting payment"],
  ["Paid", "#3a72c9", ICON.pay, "Ready to complete"],
  ["Completed", "#6a4bc4", ICON.star, "Done"],
  ["Rejected", "#d41d3d", ICON.x, "Declined"]
];
const PILL_CLASS = { "Pending approval": "pending", "Approved": "approved", "Paid": "paid", "Completed": "completed", "Rejected": "rejected" };
const statusPill = s => `<span class="status-pill ${PILL_CLASS[s] || "pending"}">${esc(s)}</span>`;
// The requests the supervisor must act on: new ones (approve / reject) and paid ones (complete).
const needsAction = b => b.status === "Pending approval" || b.status === "Paid";
const byStatus = s => bookings.filter(b => b.status === s);
const sortedBookings = () => [...bookings].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
// Approved / paid / completed bookings from today on, nearest first.
function upcomingEvents() {
  const today = new Date().toISOString().slice(0, 10);
  return bookings
    .filter(b => ["Approved", "Paid", "Completed"].includes(b.status) && b.eventDate >= today)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
}

/* ---------------- Overview ---------------- */
function renderOverview() {
  const pending = byStatus("Pending approval"), approved = byStatus("Approved"), paid = byStatus("Paid");
  const completed = byStatus("Completed"), rejected = byStatus("Rejected");
  const all = bookings.length || 1;
  const newVenues = venueRequests.filter(v => v.status === "Pending").length;
  const todo = pending.length + paid.length + newVenues;

  const hour = new Date().getHours();
  $("greeting").childNodes[0].textContent = hour < 12 ? "Good morning, " : hour < 18 ? "Good afternoon, " : "Good evening, ";
  $("heroSummary").textContent = todo
    ? `${pending.length} new request${pending.length === 1 ? "" : "s"} to review, ${paid.length} paid booking${paid.length === 1 ? "" : "s"} to complete and ${newVenues} new venue${newVenues === 1 ? "" : "s"} to check.`
    : "No requests waiting. Nice work.";
  $("sideQueueText").textContent = todo ? `${todo} item${todo === 1 ? "" : "s"} waiting` : "All requests handled";
  const bookingTodo = pending.length + paid.length;
  $("navRequests").textContent = bookingTodo; $("navRequests").hidden = bookingTodo === 0;
  $("navVenues").textContent = newVenues; $("navVenues").hidden = newVenues === 0;
  $("navSchedule").textContent = upcomingEvents().length;

  // The 4 numbers
  $("kpiPending").textContent = pending.length;
  $("kpiPendingOld").textContent = `${pending.filter(b => hoursSince(b.createdAt) > 48).length} older than 48h`;
  $("kpiPendingBar").style.width = `${pending.length / all * 100}%`;
  $("kpiApproved").textContent = approved.length;
  $("kpiApprovedBar").style.width = `${approved.length / all * 100}%`;
  $("kpiPaid").textContent = paid.length;
  $("kpiRevenue").textContent = `${bookings.reduce((sum, b) => sum + (Number(b.amountPaid) || 0), 0)} JOD`;
  $("kpiPaidBar").style.width = `${paid.length / all * 100}%`;
  $("kpiCompleted").textContent = completed.length;
  $("kpiRejected").textContent = `${rejected.length} rejected`;
  $("kpiCompletedBar").style.width = `${completed.length / all * 100}%`;

  // Action queue — oldest first
  const queue = bookings.filter(needsAction).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  $("queueCount").textContent = `${queue.length} item${queue.length === 1 ? "" : "s"}`;
  $("actionQueue").innerHTML = queue.length
    ? queue.slice(0, 6).map(b => queueRow(b, b.status === "Paid" ? "Paid — ready to mark completed" : `${b.eventType} · ${fmtDate(b.eventDate)} · ${b.attendees} people`, timeAgo(b.createdAt), hoursSince(b.createdAt) > 48)).join("")
    : `<div class="queue-empty"><span>${ICON.check}</span><b>Nothing waiting</b><small>New booking requests will appear here.</small></div>`;

  // Next events
  const next = upcomingEvents().slice(0, 5);
  $("upcomingList").innerHTML = next.length
    ? next.map(b => queueRow(b, `${b.hallName} · ${b.eventTime || "time not set"}`, `${fmtDate(b.eventDate)} · ${daysUntil(b.eventDate)}`, false)).join("")
    : `<div class="queue-empty"><span>${ICON.booking}</span><b>No upcoming events</b><small>Approved bookings will appear here.</small></div>`;

  updateCharts();
}

// One clickable row (Action queue / Next events). Clicking it opens the request.
function queueRow(b, subText, rightText, late) {
  return `<div class="queue-item" data-open="${esc(b.id)}" role="button" tabindex="0">
    <span class="q-icon booking">${ICON.booking}</span>
    <div><b>${esc(b.organization)} → ${esc(b.hallName)}</b><small>${esc(subText)}</small></div>
    <span class="q-age ${late ? "late" : ""}">${esc(rightText)}</span></div>`;
}

/* ---------------- Booking requests ---------------- */
let statusFilter = "";   // "" = all
function renderRequests() {
  const rows = sortedBookings(), total = rows.length || 1;

  // Pipeline (5 boxes, click one to filter)
  $("pipeline").innerHTML = STAGES.map(([s, color, icon, label], i) => {
    const n = rows.filter(r => r.status === s).length;
    return `<button class="stage ${statusFilter === s ? "active" : ""}" data-stage="${s}" style="--c:${color};--p:${(n / total).toFixed(3)}">
      <div class="stage-top"><span class="stage-ic">${icon}</span><span class="stage-step">0${i + 1}</span></div>
      <b>${n}</b><small>${s} · ${label}</small></button>`;
  }).join("");

  // Table
  const q = $("bookingSearch").value.trim().toLowerCase();
  const list = rows
    .filter(r => !statusFilter || r.status === statusFilter)
    .filter(r => !q || [r.id, r.organization, r.hallName, r.contactName, r.governorate].some(v => String(v || "").toLowerCase().includes(q)))
    .sort((a, b) => (needsAction(b) - needsAction(a)) || new Date(b.createdAt) - new Date(a.createdAt));

  $("bookingTableTitle").textContent = statusFilter ? `${statusFilter} requests` : "All requests";
  $("clearBookingFilter").hidden = !statusFilter;
  $("bookingsBody").innerHTML = list.map(r => `<tr>
    <td><span class="request-id">${esc(r.id)}</span><small class="cell-subtext">${timeAgo(r.createdAt)}</small></td>
    <td><div class="org-cell">${avatar(r.organization || "?")}<div><b>${esc(r.organization)}</b><small>${esc(r.contactName)}</small></div></div></td>
    <td>${esc(r.hallName)}<small class="cell-subtext">${esc(r.governorate)}</small></td>
    <td>${fmtDate(r.eventDate)}<small class="cell-subtext">${esc(r.eventTime || "")}</small></td>
    <td>${Number(r.attendees) || 0}</td>
    <td><b>${Number(r.price) || 0}</b> JOD</td>
    <td>${statusPill(r.status)}</td>
    <td><button class="record-action ${needsAction(r) ? "verify" : "print"}" data-open="${esc(r.id)}">${needsAction(r) ? "Review" : "View"}</button></td>
  </tr>`).join("") || '<tr><td colspan="8" class="empty-records">No booking requests here.</td></tr>';
}

/* ---------------- Event schedule ---------------- */
function renderSchedule() {
  $("scheduleBody").innerHTML = upcomingEvents().map(r => `<tr>
    <td><b>${fmtDate(r.eventDate)}</b><small class="cell-subtext">${daysUntil(r.eventDate)} · ${esc(r.eventTime || "")}</small></td>
    <td>${esc(r.hallName)}<small class="cell-subtext">${esc(r.governorate)}</small></td>
    <td>${esc(r.eventType)}</td>
    <td><div class="org-cell">${avatar(r.organization || "?")}<div><b>${esc(r.organization)}</b><small>${esc(r.phone)}</small></div></div></td>
    <td>${Number(r.attendees) || 0}</td>
    <td>${statusPill(r.status)}</td>
    <td><button class="record-action print" data-open="${esc(r.id)}">View</button></td>
  </tr>`).join("") || '<tr><td colspan="7" class="empty-records">No upcoming events yet.</td></tr>';
}

/* ---------------- Halls ---------------- */
function renderHalls() {
  const upcoming = upcomingEvents();
  $("hallsBody").innerHTML = halls.map(h => {
    const mine = bookings.filter(b => b.hallId === h.id);
    const paidTotal = mine.reduce((sum, b) => sum + (Number(b.amountPaid) || 0), 0);
    return `<tr>
      <td><div class="org-cell">${avatar(h.name)}<div><b>${esc(h.name)}</b><small>${h.isActive ? "Open for booking" : "Not active"}</small></div></div></td>
      <td>${esc(h.governorate)}</td>
      <td>${h.capacity} people</td>
      <td><b>${h.price}</b> JOD</td>
      <td>${mine.length}</td>
      <td>${mine.filter(b => b.status === "Pending approval").length}</td>
      <td>${upcoming.filter(b => b.hallId === h.id).length}</td>
      <td><b>${paidTotal}</b> JOD</td>
      <td>${h.stripeConnected
        ? `<span class="status-pill approved">Connected</span>${h.iban ? `<small class="cell-subtext">${esc(h.bankName)} · ${esc(maskIban(h.iban))}</small>` : ""}`
        : `<button class="record-action verify" data-connect-hall="${h.id}">Connect to Stripe</button>`}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="9" class="empty-records">No halls yet.</td></tr>';
}

// "JO94CBJO0010000000000131000302" → "JO94 •••• 0302" (short version for the table)
const maskIban = iban => iban.length > 8 ? `${iban.slice(0, 4)} •••• ${iban.slice(-4)}` : iban;
// "JO94CBJO..." → "JO94 CBJO 0010 ..." (easier to read)
const groupIban = iban => String(iban || "").replace(/(.{4})(?=.)/g, "$1 ");

// Halls → "Connect to Stripe": creates the hall's Stripe account so it can receive its 70%.
// POST /api/conference/halls/{id}/stripe
$("hallsBody").addEventListener("click", async e => {
  const button = e.target.closest("[data-connect-hall]");
  if (!button) return;
  button.disabled = true; button.textContent = "Connecting…";
  try { await Api.post(`/api/conference/halls/${button.dataset.connectHall}/stripe`, {}); }
  catch (err) { toast(err.message); button.disabled = false; button.textContent = "Connect to Stripe"; return; }
  toast("The hall is connected to Stripe — it now receives its share of every booking.");
  await loadAll();
});

/* ---------------- New venue requests ---------------- */
const VENUE_PILL = { Pending: ["pending", "Under review"], Approved: ["approved", "Approved · listed"], Rejected: ["rejected", "Rejected"] };
const venuePill = s => `<span class="status-pill ${VENUE_PILL[s]?.[0] || "pending"}">${esc(VENUE_PILL[s]?.[1] || s)}</span>`;
function renderVenues() {
  const q = $("venueSearch").value.trim().toLowerCase();
  const list = venueRequests
    .filter(v => !q || [v.id, v.name, v.ownerName, v.governorate, v.contactName].some(x => String(x || "").toLowerCase().includes(q)))
    .sort((a, b) => ((b.status === "Pending") - (a.status === "Pending")) || new Date(b.createdAt) - new Date(a.createdAt));
  $("venuesBody").innerHTML = list.map(v => `<tr>
    <td><span class="request-id">${esc(v.id)}</span><small class="cell-subtext">${timeAgo(v.createdAt)}</small></td>
    <td><div class="org-cell">${avatar(v.name || "?")}<div><b>${esc(v.name)}</b><small>${esc(v.entityType)}</small></div></div></td>
    <td>${esc(v.ownerName)}<small class="cell-subtext">${esc(v.contactName)}</small></td>
    <td>${esc(v.governorate)}</td>
    <td>${Number(v.capacity) || 0} people</td>
    <td><b>${Number(v.price) || 0}</b> JOD</td>
    <td>${venuePill(v.status)}</td>
    <td><button class="record-action ${v.status === "Pending" ? "verify" : "print"}" data-open-venue="${v.number}">${v.status === "Pending" ? "Review" : "View"}</button></td>
  </tr>`).join("") || '<tr><td colspan="8" class="empty-records">No venue requests yet.</td></tr>';
}

let openVenueId = null;
async function openVenueDrawer(number) {
  const v = venueRequests.find(x => x.number === Number(number));
  if (!v) return;
  openId = null; openVenueId = v.number;
  const docs = v.documents || [];
  const decision = v.status === "Approved"
    ? `<div class="final-banner done"><span>${ICON.check}</span><div><b>Venue approved and listed</b><br>${esc(v.note || "The hall is now on the booking page.")}</div></div>`
    : v.status === "Rejected"
    ? `<div class="final-banner no"><span>${ICON.x}</span><div><b>Request rejected</b><br>${esc(v.note || "No reason recorded.")}</div></div>`
    : `<h3>Message to the venue owner <small>required to reject</small></h3>
       <textarea class="note-field" id="decisionNote" placeholder="Shown in the owner's “My Requests”…"></textarea>
       <p class="hint">Approving creates the hall on the booking page with this photo, price and capacity, and connects it to Stripe so it receives 70% of every booking.</p>`;

  $("drawerBody").innerHTML = `
    <header class="drawer-head"><svg class="hero-ecg ecg" data-cycles="4" viewBox="0 0 600 60" preserveAspectRatio="none"><path class="ecg-base"/><path class="ecg-trace"/></svg>
      <div class="org-cell">${avatar(v.name || "?", true)}<div><h2 id="drawerTitle">${esc(v.name)}</h2><p>${esc(v.id)} · ${esc(v.ownerName)}</p></div></div>${venuePill(v.status)}</header>
    <section class="drawer-section"><h3>Venue photo</h3><div id="venuePhoto" style="height:190px;border-radius:14px;background:#f4f2f6;overflow:hidden"></div></section>
    <section class="drawer-section"><h3>Venue details</h3><div class="info-grid">
      <div><span>Entity type</span><b>${esc(v.entityType)}</b></div>
      <div><span>Governorate</span><b>${esc(v.governorate)}</b></div>
      <div class="wide"><span>Address</span><b>${esc(v.location)}</b></div>
      <div><span>Capacity</span><b>${Number(v.capacity) || 0} people</b></div>
      <div><span>Price</span><b>${Number(v.price) || 0} JOD / event</b></div>
      <div class="wide"><span>Event types</span><b>${v.events.map(esc).join(", ") || "—"}</b></div>
      <div class="wide"><span>Facilities</span><b>${v.features.map(esc).join(", ") || "—"}</b></div>
      <div class="wide"><span>Description</span><b>${esc(v.description) || "—"}</b></div>
    </div></section>
    <section class="drawer-section"><h3>Contact person</h3><div class="info-grid">
      <div><span>Name</span><b>${esc(v.contactName)}</b></div>
      <div><span>Job title</span><b>${esc(v.contactRole) || "—"}</b></div>
      <div><span>Phone</span><b>${esc(v.phone)}</b></div>
      <div><span>Email</span><b>${esc(v.email)}</b></div>
    </div></section>
    <section class="drawer-section"><h3>Bank details <small>the hall receives 70% of every booking here</small></h3><div class="info-grid">
      <div><span>Account holder</span><b>${esc(v.bankAccountHolder) || "—"}</b></div>
      <div><span>Bank</span><b>${esc(v.bankName) || "—"}</b></div>
      <div class="wide"><span>IBAN</span><b style="font-family:ui-monospace,Consolas,monospace;letter-spacing:.04em">${esc(groupIban(v.iban)) || "—"}</b></div>
      <div class="wide"><span>SWIFT / BIC</span><b>${esc(v.swiftCode) || "—"}</b></div>
    </div></section>
    <section class="drawer-section"><h3>Documents <small>${docs.length} attached</small></h3><div class="doc-list">${docs.map((d, i) => `<div class="doc-row"><span class="doc-ic">${ICON.doc}</span><div><b>${esc(d.label)}</b><small>${esc(d.fileName)}</small></div><button class="record-action print" data-venue-doc="${i}">Open</button></div>`).join("") || '<p class="hint">No documents attached.</p>'}</div></section>
    <section class="drawer-section">${decision}</section>
    <div style="height:20px"></div>`;
  $("drawerFoot").innerHTML = v.status === "Pending"
    ? `<button class="ghost-button danger" data-venue-act="reject">Reject</button><button class="primary-button success" data-venue-act="approve">Approve &amp; list venue <span>→</span></button>`
    : "";

  drawEcg($("drawerBody"));
  $("drawerBody").scrollTop = 0;
  $("drawer").classList.add("open"); $("drawerBackdrop").classList.add("open");
  $("drawer").setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden";

  // The photo needs our token (the venue is not public yet) → Api.file
  try {
    const url = URL.createObjectURL(await Api.file(v.photoUrl));
    $("venuePhoto").innerHTML = `<img src="${url}" alt="${esc(v.name)}" style="width:100%;height:100%;object-fit:cover">`;
  } catch { $("venuePhoto").innerHTML = '<p class="hint" style="padding:16px">The photo could not be loaded.</p>'; }
}

// Approve / reject a venue request and open its documents
$("drawer").addEventListener("click", async e => {
  if (!openVenueId) return;
  const v = venueRequests.find(x => x.number === openVenueId);

  const doc = e.target.closest("[data-venue-doc]");
  if (doc) { openBookingDoc({ ...v.documents[doc.dataset.venueDoc], uploaded: true }, v.ownerName, "/api/venues/documents/"); return; }

  const button = e.target.closest("[data-venue-act]");
  if (!button) return;
  const action = button.dataset.venueAct, note = $("decisionNote")?.value.trim() || "";
  if (action === "reject" && !note) { shakeField($("decisionNote"), "Add a short reason for the venue owner."); return; }

  // PUT /api/conference/venue-requests/{id}
  let answer;
  try { answer = await Api.put(`/api/conference/venue-requests/${v.number}`, { action, note }); }
  catch (err) { toast(err.message); return; }

  if (action === "approve") bloodBurst("#13895f");
  // The hall is listed even if Stripe failed; then it can be connected later from "Halls".
  toast(action !== "approve" ? `${v.id} rejected.`
    : answer?.stripeError ? `${v.name} is listed, but it is not connected to Stripe yet (${answer.stripeError}). Use “Connect to Stripe” in Halls.`
    : `${v.name} is now listed and connected to Stripe.`);
  const number = v.number;
  await loadAll();
  openVenueDrawer(number);   // show the new status
});

/* ---------------- Payment split of a paid booking: 70% hall / 30% BloodLink ---------------- */
function paymentSplit(r) {
  if (r.status !== "Paid" && r.status !== "Completed") return "";
  if (!(Number(r.hallShare) > 0)) return "";   // paid before the split was added (or settled offline)
  const sent = r.hallPaid
    ? `<span class="status-pill approved" style="display:inline-flex">Sent</span>`
    : `<span class="status-pill pending" style="display:inline-flex">Not sent yet</span>`;
  return `<section class="drawer-section"><h3>Payment split <small>Stripe</small></h3><div class="info-grid">
      <div><span>Paid by the hospital</span><b>${Number(r.price) || 0} JOD</b></div>
      <div><span>BloodLink fee (30%)</span><b>${Number(r.platformFee)} JOD</b></div>
      <div><span>Hall's share (70%)</span><b>${Number(r.hallShare)} JOD</b></div>
      <div><span>Transfer to the hall</span><b>${sent}</b></div>
    </div>
    ${r.hallPaid ? "" : `<p class="hint">${r.hallStripeConnected ? "The transfer to the hall failed." : "The hall is not connected to Stripe yet — connect it in Halls first."}</p>
      <button class="record-action verify" type="button" data-send-share style="margin-top:8px">Send 70% to the hall</button>`}
  </section>`;
}

/* ---------------- Drawer: one request ---------------- */
let openId = null;
function openDrawer(id) {
  const r = bookings.find(b => b.id === id);
  if (!r) return;
  openId = id; openVenueId = null;

  // Progress steps
  const flow = ["Pending approval", "Approved", "Paid", "Completed"];
  const idx = flow.indexOf(r.status);
  const steps = r.status === "Rejected"
    ? `<ol class="status-steps"><li class="done">Submitted</li><li class="stop">Rejected</li></ol>`
    : `<ol class="status-steps">${flow.map((s, i) => `<li class="${i <= idx ? "done" : ""} ${i === idx + 1 ? "current" : ""}">${s === "Pending approval" ? "Submitted" : s}</li>`).join("")}</ol>`;
  const docs = r.documents || [];

  // The bottom part: a message box while a decision is possible, a banner when it is final.
  let decision;
  if (r.status === "Completed") decision = `<div class="final-banner done"><span>${ICON.star}</span><div><b>Booking completed</b><br>${esc(r.adminNote || "The requester sees this booking as completed.")}</div></div>`;
  else if (r.status === "Rejected") decision = `<div class="final-banner no"><span>${ICON.x}</span><div><b>Request rejected</b><br>${esc(r.adminNote || "No reason recorded.")}</div></div>`;
  else decision = `<h3>Message to requester <small>${r.status === "Pending approval" ? "required to reject" : "optional"}</small></h3>
    <textarea class="note-field" id="decisionNote" placeholder="Shown in the user's “My Requests”…"></textarea>
    ${r.adminNote ? `<p class="hint"><b>Last message sent:</b> ${esc(r.adminNote)}</p>` : ""}
    <p class="hint">${r.status === "Approved" ? "Approved — the requester can now pay. You can also mark it completed if it was settled offline." : r.status === "Paid" ? "Payment received. Mark it completed once the event is done." : "Approving unlocks payment for the requester."}</p>`;

  $("drawerBody").innerHTML = `
    <header class="drawer-head"><svg class="hero-ecg ecg" data-cycles="4" viewBox="0 0 600 60" preserveAspectRatio="none"><path class="ecg-base"/><path class="ecg-trace"/></svg>
      <div class="org-cell">${avatar(r.organization || "?", true)}<div><h2 id="drawerTitle">${esc(r.hallName)}</h2><p>${esc(r.id)} · ${esc(r.organization)}</p></div></div>${statusPill(r.status)}</header>
    <section class="drawer-section"><h3>Progress <small>what the requester sees</small></h3>${steps}</section>
    <section class="drawer-section"><h3>Event details</h3><div class="info-grid">
      <div><span>Event type</span><b>${esc(r.eventType)}</b></div>
      <div><span>Date & time</span><b>${fmtDate(r.eventDate)} · ${esc(r.eventTime)}</b></div>
      <div><span>Attendees</span><b>${Number(r.attendees) || 0} people</b></div>
      <div><span>Booking fee</span><b>${Number(r.price) || 0} JOD${r.paymentMethod ? ` · paid by ${esc(r.paymentMethod)}` : ""}</b></div>
      <div><span>Contact</span><b>${esc(r.contactName)}</b></div>
      <div><span>Phone</span><b>${esc(r.phone)}</b></div>
      <div class="wide"><span>Email</span><b>${esc(r.email)}</b></div>
      <div class="wide"><span>Description</span><b>${esc(r.description)}</b></div>
    </div></section>
    ${paymentSplit(r)}
    <section class="drawer-section"><h3>Documents <small>${docs.length}/3 attached</small></h3><div class="doc-list">${docs.map((d, i) => `<div class="doc-row"><span class="doc-ic">${ICON.doc}</span><div><b>${esc(d.label)}</b><small>${esc(d.fileName)}${d.uploaded ? "" : " · name only"}</small></div><button class="record-action print" data-preview="${i}">${d.uploaded ? "Open" : "Preview"}</button></div>`).join("") || '<p class="hint">No documents attached.</p>'}</div></section>
    <section class="drawer-section">${decision}</section>
    <div style="height:20px"></div>`;

  // Buttons (depend on the status)
  $("drawerFoot").innerHTML =
    r.status === "Pending approval" ? `<button class="ghost-button danger" data-act="reject-booking">Reject</button><button class="primary-button success" data-act="approve">Approve request <span>→</span></button>`
    : r.status === "Approved" ? `<button class="ghost-button danger" data-act="reject-booking">Reject</button><button class="primary-button violet" data-act="complete">Mark as completed <span>→</span></button>`
    : r.status === "Paid" ? `<button class="primary-button violet" data-act="complete">Mark as completed <span>→</span></button>`
    : "";

  drawEcg($("drawerBody"));
  $("drawerBody").scrollTop = 0;
  $("drawer").classList.add("open"); $("drawerBackdrop").classList.add("open");
  $("drawer").setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden";
}
function closeDrawer() {
  openId = null; openVenueId = null;
  $("drawer").classList.remove("open"); $("drawerBackdrop").classList.remove("open");
  $("drawer").setAttribute("aria-hidden", "true"); document.body.style.overflow = "";
}
$("drawerClose").addEventListener("click", closeDrawer);
$("drawerBackdrop").addEventListener("click", closeDrawer);

// Buttons inside the drawer: Approve / Reject / Mark as completed / Preview
$("drawer").addEventListener("click", async e => {
  if (!openId) return;
  const r = bookings.find(b => b.id === openId);

  const preview = e.target.closest("[data-preview]");
  if (preview) { openBookingDoc(r.documents[preview.dataset.preview], r.organization); return; }

  // "Send 70% to the hall" — POST /api/conference/bookings/{id}/transfer
  const send = e.target.closest("[data-send-share]");
  if (send) {
    send.disabled = true;
    try { await Api.post(`/api/conference/bookings/${encodeURIComponent(r.id)}/transfer`, {}); }
    catch (err) { toast(err.message); send.disabled = false; return; }
    toast(`${r.hallShare} JOD sent to ${r.hallName}.`);
    const id = r.id; await loadAll(); openDrawer(id);
    return;
  }

  const button = e.target.closest("[data-act]");
  if (!button) return;
  const action = button.dataset.act, note = $("decisionNote")?.value.trim() || "";
  if (action === "reject-booking" && !note) { shakeField($("decisionNote"), "Add a short reason for the requester."); return; }

  // PUT /api/conference/bookings/{id}
  try { await Api.put(`/api/conference/bookings/${encodeURIComponent(r.id)}`, { action, note }); }
  catch (err) { toast(err.message); return; }

  if (action !== "reject-booking") bloodBurst(action === "complete" ? "#6a4bc4" : "#13895f");
  toast({
    approve: `${r.id} approved — payment is now unlocked for the requester.`,
    "reject-booking": `${r.id} rejected.`,
    complete: `${r.id} marked completed — the user will see it in My Requests.`
  }[action]);
  const id = r.id;
  await loadAll();
  openDrawer(id);   // show the new status
});

/* ---------------- Document preview ----------------
   GET /api/halls/documents/{id} returns the real uploaded file (needs our token, so we use Api.file).
   PDF and images open inside the page; Word files get a Download button. */
let docUrl = null;
async function openBookingDoc(d, owner, baseUrl = "/api/halls/documents/") {
  // Old requests (sent before file upload was added) only have the file name.
  if (!d.uploaded) {
    showDoc(d.label, d.fileName, owner, `<p class="hint">This request was sent before file upload was added, so only the file name was saved. Ask the requester to send the file again.</p>`);
    return;
  }
  let blob;
  try { blob = await Api.file(`${baseUrl}${d.id}`); } catch (err) { toast(err.message); return; }
  if (docUrl) URL.revokeObjectURL(docUrl);
  docUrl = URL.createObjectURL(blob);
  const view = blob.type.startsWith("image/") ? `<img src="${docUrl}" alt="${esc(d.label)}" style="width:100%;max-height:60vh;object-fit:contain;border-radius:12px;background:#f7f6fa">`
    : blob.type === "application/pdf" ? `<iframe src="${docUrl}" title="${esc(d.label)}" style="width:100%;height:60vh;border:1px solid var(--line);border-radius:12px"></iframe>`
    : `<p class="hint">This file type cannot be shown in the browser. Download it to open it.</p>`;
  showDoc(d.label, d.fileName, owner, view + `<a class="ghost-button" href="${docUrl}" download="${esc(d.fileName)}" style="margin-top:14px">Download</a>`);
}
function showDoc(title, file, owner, content) {
  $("docSheet").innerHTML = `<div class="doc-brand"><span>♥ BloodLink</span><small style="color:var(--muted);font:600 11px 'DM Sans'">${esc(file)}</small></div><h4>${esc(title)}</h4><p>Sent by <b>${esc(owner)}</b></p>${content}<div style="margin-top:14px"><button class="ghost-button" id="closeDoc">Close preview</button></div>`;
  $("docModal").classList.add("open"); $("docModal").setAttribute("aria-hidden", "false");
}
function closeDoc() { $("docModal").classList.remove("open"); $("docModal").setAttribute("aria-hidden", "true"); }
$("docModal").addEventListener("click", e => { if (e.target === $("docModal") || e.target.id === "closeDoc") closeDoc(); });

/* ---------------- Charts (Chart.js) ---------------- */
let activityChart = null, bookingChart = null;
const PIPE_COLORS = { "Pending approval": "#f0a531", "Approved": "#13895f", "Paid": "#3a72c9", "Completed": "#6a4bc4", "Rejected": "#d41d3d" };
// The last 6 months: [{ key: "2026-12", label: "Dec" }, ...]
function lastSixMonths() {
  return [...Array(6)].map((_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i);
    return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString("en-GB", { month: "short" }) };
  });
}
function initCharts() {
  if (typeof Chart === "undefined") {
    document.querySelectorAll(".chart-wrap,.donut-wrap canvas").forEach(c => c.insertAdjacentHTML("afterend", '<p class="hint">Charts could not load. Check your internet connection.</p>'));
    return;
  }
  Chart.defaults.font.family = '"DM Sans", sans-serif'; Chart.defaults.font.size = 12; Chart.defaults.color = "#8b8c9e";
  const line = (label, color) => ({ label, data: [], borderColor: color, backgroundColor: "transparent", tension: .42, pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: "#fff", pointBorderWidth: 2.5, borderWidth: 3 });
  activityChart = new Chart($("activityChart"), {
    type: "line",
    data: { labels: lastSixMonths().map(m => m.label), datasets: [line("New requests", "#f0a531"), line("Approved", "#13895f")] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, border: { display: false } }, y: { beginAtZero: true, grid: { color: "#f1eef2" }, border: { display: false }, ticks: { maxTicksLimit: 5, precision: 0 } } } }
  });
  bookingChart = new Chart($("bookingChart"), {
    type: "doughnut",
    data: { labels: Object.keys(PIPE_COLORS), datasets: [{ data: [0, 0, 0, 0, 0], backgroundColor: Object.values(PIPE_COLORS), borderColor: "#fff", borderWidth: 3, borderRadius: 6, spacing: 2, hoverOffset: 10 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: "74%", plugins: { legend: { display: false } } }
  });
}
function updateCharts() {
  // Donut: how many requests in each status
  const counts = Object.keys(PIPE_COLORS).map(s => byStatus(s).length);
  $("donutTotal").textContent = bookings.length;
  $("bookingLegend").innerHTML = Object.entries(PIPE_COLORS).map(([s, c], i) => `<div class="blood-legend-item"><i style="background:${c}"></i><span>${s}</span><b>${counts[i]}</b></div>`).join("");
  if (bookingChart) { bookingChart.data.datasets[0].data = counts; bookingChart.update(); }

  // Line: requests per month (real data, by the date the request was sent)
  if (activityChart) {
    const months = lastSixMonths().map(m => m.key);
    const inMonth = (list, key) => list.filter(b => (b.createdAt || "").slice(0, 7) === key).length;
    const approvedOrLater = bookings.filter(b => ["Approved", "Paid", "Completed"].includes(b.status));
    activityChart.data.datasets[0].data = months.map(k => inMonth(bookings, k));
    activityChart.data.datasets[1].data = months.map(k => inMonth(approvedOrLater, k));
    activityChart.update();
  }
}

/* ---------------- Notifications bell (js/notifications.js) ---------------- */
const bell = Notifications.attach($("notificationButton"), () => [
  ...venueRequests.filter(v => v.status === "Pending").map(v => ({
    id: `venue-${v.number}`,
    icon: "🏛",
    tone: "amber",
    title: `New venue: ${v.name}`,
    text: `${v.ownerName} · ${v.governorate} · ${v.capacity} people`,
    time: v.createdAt,
    onClick: () => { navigate("venues"); openVenueDrawer(v.number); }
  })),
  ...bookings.filter(needsAction).map(b => ({
    id: `conf-${b.id}-${b.status}`,
    icon: b.status === "Paid" ? "💳" : "📥",
    tone: b.status === "Paid" ? "blue" : "amber",
    title: b.status === "Paid" ? `${b.organization} paid` : `New request from ${b.organization}`,
    text: b.status === "Paid" ? `${b.hallName} · ready to mark completed` : `${b.hallName} · ${fmtDate(b.eventDate)}`,
    time: b.createdAt,
    onClick: () => openDrawer(b.id)
  }))
]);

/* ---------------- Navigation between sections ---------------- */
const LABELS = { overview: "Overview", requests: "Booking requests", schedule: "Event schedule", venues: "New venue requests", halls: "Halls" };
function navigate(section) {
  if (!LABELS[section]) section = "overview";
  document.querySelectorAll(".page-section").forEach(el => { const on = el.id === section; el.classList.toggle("hidden-section", !on); el.classList.toggle("visible", on); });
  document.querySelectorAll(".nav-item[data-section]").forEach(a => a.classList.toggle("active", a.dataset.section === section));
  $("crumbTitle").textContent = LABELS[section];
  if (section === "overview") { activityChart?.resize(); bookingChart?.resize(); }
  $("sidebar").classList.remove("open"); $("menuButton").setAttribute("aria-expanded", "false");
  history.replaceState(null, "", `#${section}`);
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  countUp($(section));
}
document.querySelectorAll(".nav-item[data-section]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); navigate(a.dataset.section); }));
document.addEventListener("click", e => {
  const go = e.target.closest("[data-go]");
  if (go) { e.preventDefault(); navigate(go.dataset.go); return; }
  // KPI card → request list filtered by that status
  const card = e.target.closest("[data-go-status]");
  if (card) { statusFilter = card.dataset.goStatus; renderRequests(); navigate("requests"); return; }
  const open = e.target.closest("[data-open]");
  if (open) { openDrawer(open.dataset.open); return; }
  const openVenue = e.target.closest("[data-open-venue]");
  if (openVenue) openVenueDrawer(openVenue.dataset.openVenue);
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches?.(".queue-item")) e.target.click();
  if (e.key === "Escape") { if ($("docModal").classList.contains("open")) closeDoc(); else if (openId || openVenueId) closeDrawer(); }
});
$("pipeline").addEventListener("click", e => { const s = e.target.closest("[data-stage]"); if (!s) return; statusFilter = statusFilter === s.dataset.stage ? "" : s.dataset.stage; renderRequests(); });
$("clearBookingFilter").addEventListener("click", () => { statusFilter = ""; renderRequests(); });
$("bookingSearch").addEventListener("input", renderRequests);
$("venueSearch").addEventListener("input", renderVenues);
$("menuButton").addEventListener("click", () => { const o = $("sidebar").classList.toggle("open"); $("menuButton").setAttribute("aria-expanded", String(o)); });
// "Sign out" is handled by api.js (the button has data-logout).

function renderAll() { renderOverview(); renderRequests(); renderSchedule(); renderVenues(); renderHalls(); }

/* ---------------- Motion layer (same as the admin console) ---------------- */
let toastTimer;
function toast(m) { const el = $("toast"); el.textContent = m; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3200); }
function shakeField(f, msg) { if (!f) return; f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); f.focus(); toast(msg); }
function ecgPath(w, h, cycles) { const mid = h * .55, step = w / cycles; let d = `M0 ${mid}`; for (let i = 0; i < cycles; i++) { const x = i * step, u = step / 20; d += ` L${x + u * 5} ${mid} Q${x + u * 6} ${mid - h * .12} ${x + u * 7} ${mid} L${x + u * 8} ${mid} L${x + u * 8.6} ${mid + h * .12} L${x + u * 9.4} ${h * .06} L${x + u * 10.3} ${h * .94} L${x + u * 11} ${mid} L${x + u * 12.5} ${mid} Q${x + u * 14} ${mid - h * .2} ${x + u * 15.5} ${mid} L${x + step} ${mid}`; } return d; }
function drawEcg(root = document) { root.querySelectorAll("svg.ecg").forEach(svg => { const [, , w, h] = svg.getAttribute("viewBox").split(" ").map(Number); const d = ecgPath(w, h, Number(svg.dataset.cycles) || 3); svg.querySelectorAll("path").forEach(p => { p.setAttribute("d", d); p.setAttribute("pathLength", "1000"); }); }); }
function tickClock() { $("liveClock").textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); }
function countUp(root) {
  if (reduceMotion || !root) return;
  root.querySelectorAll(".metric-value, .donut-center strong, .stage b").forEach(el => {
    const node = [...el.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.textContent)); if (!node) return;
    const raw = node.textContent, m = raw.match(/\d[\d,]*(\.\d+)?/); if (!m) return;
    const target = parseFloat(m[0].replace(/,/g, "")), start = performance.now();
    (function tick(now) { if (!node.isConnected) return; const p = Math.min(1, (now - start) / 1100), e = 1 - Math.pow(1 - p, 4); node.textContent = p < 1 ? raw.replace(m[0], Math.round(target * e)) : raw; if (p < 1) requestAnimationFrame(tick); })(start);
  });
}
document.addEventListener("pointerdown", e => { window.__lastPointer = { x: e.clientX, y: e.clientY }; }, true);
function bloodBurst(color) {
  if (reduceMotion) return;
  const { x, y } = window.__lastPointer || { x: innerWidth / 2, y: innerHeight / 2 };
  const ring = document.createElement("span"); ring.className = "burst-ring"; ring.style.cssText = `left:${x}px;top:${y}px;border-color:${color};z-index:95`;
  document.body.appendChild(ring); ring.addEventListener("animationend", () => ring.remove());
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16 + Math.random() * .4, dist = 50 + Math.random() * 60, d = document.createElement("span"); d.className = "burst-drop";
    d.style.cssText = `left:${x}px;top:${y}px;z-index:96;--tx:${Math.cos(a) * dist}px;--ty:${Math.sin(a) * dist + 20}px;--r:${a * 57 + 45}deg;--c:${i % 2 ? "#ffffff" : color};width:${6 + Math.random() * 7}px;height:${6 + Math.random() * 7}px`;
    document.body.appendChild(d); d.addEventListener("animationend", () => d.remove());
  }
}

/* ---------------- Start ---------------- */
drawEcg(); tickClock(); setInterval(tickClock, 15000);
$("todayDate").textContent = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
initCharts();
renderAll();
loadAll();   // get the real data from the server
setInterval(loadAll, 60 * 1000);   // and check for new requests every minute
const startSection = location.hash.slice(1); if (LABELS[startSection] && startSection !== "overview") navigate(startSection);
(function hideLoader() {
  const loader = $("pageLoader"); if (!loader) return;
  const hide = () => { loader.classList.add("done"); setTimeout(() => loader.remove(), 700); countUp(document.querySelector(".page-section:not(.hidden-section)")); };
  if (reduceMotion) { loader.remove(); return; }
  if (document.readyState === "complete") setTimeout(hide, 900); else window.addEventListener("load", () => setTimeout(hide, 900), { once: true });
  setTimeout(() => { if (loader.isConnected) hide(); }, 3000);
})();

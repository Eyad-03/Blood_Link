const $ = id => document.getElementById(id);
Api.requireLogin(["Donor"]);

/* Requests come from the server: GET /api/requests/received (Controllers/RequestsController.cs) */
let requests = [];
let profile = {};               // my profile: name, blood type, city, availability (GET /api/profile)
let activeFilter = "All";       // status chosen in the Status dropdown
let sortMode = "nearest";       // nearest | urgent | newest
let selectedRequestId = null;   // the request shown in the details panel
let hlId = null;                // the waiting request highlighted in the list and on the radar
let page = 1;
const PAGE_SIZE = 5;            // requests per page
BloodChat.init({ me: "donor" });

function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function readRequests() { return requests; }
function initialsOf(r) { return r.initials || String(r.recipientName || "?").split(" ").map(n => n[0]).join("").slice(0, 2); }
// "57.1 km away" -> 57.1 (NaN when the server has no distance)
function kmOf(r) { return parseFloat(String(r.distance || "").replace(/[^\d.]/g, "")); }
function priorityOf(r) { return r.priority || "Normal"; }
function statusClass(status) { return ({ Pending: "pending", Accepted: "accepted", Declined: "declined", Completed: "completed" })[status] || "pending"; }
function statusLabel(status) { return ({ Pending: "Awaiting", Accepted: "Accepted", Declined: "Declined", Completed: "Completed" })[status] || status; }
const PRIORITY_COLOR = { Urgent: "#e32945", High: "#e0a02a", Normal: "#4779d3" };
const STATUS_DOT = { All: "#9aa3b4", Pending: "#e0a02a", Accepted: "#0e9b70", Completed: "#4779d3", Declined: "#e32945" };

async function loadRequests() {
    try { requests = await Api.get("/api/requests/received"); }
    catch (err) { toast(err.message); }
    renderRequests();
}

// The order of the list: nearest / most urgent / newest.
function sortedRows(rows) {
    const rank = r => ({ Urgent: 0, High: 1, Normal: 2 }[r.priority] ?? 3);
    const km = r => Number.isNaN(kmOf(r)) ? Infinity : kmOf(r);
    return [...rows].sort((a, b) => sortMode === "urgent" ? rank(a) - rank(b) || km(a) - km(b)
        : sortMode === "newest" ? new Date(b.dateValue) - new Date(a.dateValue) : km(a) - km(b));
}

// Top numbers + the counters inside the Status dropdown.
function renderSummary(rows) {
    const count = s => rows.filter(r => r.status === s).length;
    $("totalCount").textContent = rows.length;
    $("pendingCount").textContent = count("Pending");
    $("acceptedCount").textContent = count("Accepted");
    $("completedCount").textContent = count("Completed");
    $("cntAll").textContent = rows.length;
    ["Pending", "Accepted", "Completed", "Declined"].forEach(s => $("cnt" + s).textContent = count(s));
}

// animate = false is not needed any more: the list is simply redrawn.
function renderRequests() {
    const all = readRequests(); renderSummary(all);
    const q = $("searchInput").value.trim().toLowerCase();
    const rows = sortedRows(all.filter(r => (activeFilter === "All" || r.status === activeFilter) && (!q || [r.recipientName, r.id, r.location, r.bloodType, r.hospital].some(v => String(v || "").toLowerCase().includes(q)))));

    // Pagination: show PAGE_SIZE requests at a time.
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page > pages) page = pages;
    const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    $("requestList").innerHTML = pageRows.map(r => {
        const km = kmOf(r), waiting = r.status === "Pending";
        return `
    <article class="dl-item${waiting ? " waiting" : ""}" data-select="${esc(r.id)}" tabindex="0">
      <div class="dl-km"><b>${Number.isNaN(km) ? "—" : km}</b><small>${Number.isNaN(km) ? "distance n/a" : "km away"}</small></div>
      <div class="dl-mid">
        <h3>${esc(r.recipientName)}${["Accepted", "Completed"].includes(r.status) ? `<span class="chat-badge" data-chat-badge="${esc(r.id)}" hidden></span>` : ""}</h3>
        <div class="dl-tags"><span class="blood-tag">${esc(r.bloodType)}</span><span class="priority ${priorityOf(r).toLowerCase()}">${esc(priorityOf(r))}</span><span class="status ${statusClass(r.status)}">${statusLabel(r.status)}</span></div>
      </div>
      <div class="dl-acts">${waiting ? `<button class="primary-btn dl-btn" type="button" data-accept="${esc(r.id)}">Accept</button><button class="outline-btn dl-btn" type="button" data-decline="${esc(r.id)}">Decline</button>` : `<button class="outline-btn dl-btn" type="button" data-details="${esc(r.id)}">Details</button>`}</div>
    </article>`;
    }).join("");

    $("emptyState").classList.toggle("hidden", rows.length > 0);
    $("requestList").classList.toggle("hidden", rows.length === 0);
    renderPager(pages, rows.length);
    renderStatusDropdown();
    document.querySelectorAll(".dl-chip").forEach(c => c.classList.toggle("active", c.dataset.sort === sortMode));

    // The radar always shows ALL waiting requests (not only this page / filter).
    const waitingRows = sortedRows(all.filter(r => r.status === "Pending"));
    if (!waitingRows.some(r => String(r.id) === String(hlId))) hlId = waitingRows.length ? waitingRows[0].id : null;
    renderRadar(waitingRows);
    setHighlight(hlId);
    renderDrawer();
    BloodChat.refreshBadges();
}

// The Status button shows the chosen status (red border while a filter is on).
function renderStatusDropdown() {
    $("statusValue").innerHTML = `<i style="background:${STATUS_DOT[activeFilter]}"></i>${activeFilter === "All" ? "All statuses" : activeFilter}`;
    $("statusBtn").classList.toggle("filtered", activeFilter !== "All");
    document.querySelectorAll(".dl-opt").forEach(o => o.classList.toggle("active", o.dataset.status === activeFilter));
}

// Page buttons under the list (hidden when everything fits on one page).
function renderPager(pages, total) {
    const el = $("pager");
    el.classList.toggle("hidden", pages <= 1);
    if (pages <= 1) { el.innerHTML = ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(total, page * PAGE_SIZE);
    el.innerHTML = `<span class="dl-pager-info">Showing ${from}–${to} of ${total}</span><div class="dl-pager-nav">
      <button class="dl-pager-btn" type="button" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
      ${Array.from({ length: pages }, (_, i) => `<button class="dl-pager-btn${i + 1 === page ? " active" : ""}" type="button" data-page="${i + 1}">${i + 1}</button>`).join("")}
      <button class="dl-pager-btn" type="button" data-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="Next page">›</button></div>`;
}

/* ---------- Radar: the requests that are still waiting for my answer ----------
   The server sends only the DISTANCE (not a direction), so the pin's distance from the centre is real
   and its angle is just spread around the circle (always the same angle for the same request). */
const RADAR = 366;                       // the radar is drawn in a 366 x 366 box, then scaled with %
function radarRadius(km) { return km <= 5 ? Math.max(km / 5 * 78, 60) : km <= 20 ? 78 + (km - 5) / 15 * 52 : 130 + Math.min((km - 20) / 40, 1) * 40; }
function radarAngle(r) { return ((Number(r.id) || 0) * 137.508 + 20) % 360; }
function renderRadar(waitingRows) {
    const withKm = waitingRows.filter(r => !Number.isNaN(kmOf(r)));
    let pins = "";
    withKm.forEach(r => {
        const a = radarAngle(r) * Math.PI / 180, rr = radarRadius(kmOf(r)), c = PRIORITY_COLOR[priorityOf(r)] || PRIORITY_COLOR.Normal;
        const x = RADAR / 2 + Math.cos(a) * rr, y = RADAR / 2 + Math.sin(a) * rr, pct = v => (v / RADAR * 100).toFixed(2) + "%";
        const tx = Math.min(Math.max(x, 56), RADAR - 56), ty = Math.min(y + 8, RADAR - 26);
        pins += `<div class="rd-line" data-id="${esc(r.id)}" style="--c:${c};width:${pct(rr)};transform:rotate(${radarAngle(r).toFixed(1)}deg)"></div>
          <div class="rd-halo${priorityOf(r) === "Urgent" ? " big" : ""}" style="left:${pct(x)};top:${pct(y)};--c:${c}"></div>
          <button class="rd-pin" type="button" data-id="${esc(r.id)}" style="left:${pct(x)};top:${pct(y)};--c:${c}" aria-label="${esc(r.recipientName)}, ${kmOf(r)} km"><span>${esc(r.bloodType)}</span></button>
          <div class="rd-tag" data-id="${esc(r.id)}" style="left:${pct(tx)};top:${pct(ty)};--c:${c}">${esc(String(r.recipientName).split(" ")[0])} · <b>${kmOf(r)} km</b></div>`;
    });
    const urgent = waitingRows.filter(r => priorityOf(r) === "Urgent").length;
    const nearest = withKm.length ? Math.min(...withKm.map(kmOf)) : null;
    $("radarCard").innerHTML = `
      <div class="rd-head"><div><h3>Waiting for your answer</h3><span>Only requests you haven't accepted yet</span></div><em>Within 60 km</em></div>
      <div class="rd-rw">
        <div class="rd-disc d3"></div><div class="rd-disc d2"></div><div class="rd-disc d1"></div><div class="rd-cross"></div><div class="rd-clip"><div class="rd-sweep"></div></div>
        <span class="rd-rl" style="top:26.2%">5 km</span><span class="rd-rl" style="top:12%">20 km</span><span class="rd-rl" style="top:-1%">60 km</span>
        ${pins}<div class="rd-you">You</div>
        ${waitingRows.length ? "" : `<div class="rd-empty"><b>No requests waiting</b><span>New ones appear here as soon as they arrive.</span></div>`}
      </div>
      <div class="rd-legend"><span><i style="background:${PRIORITY_COLOR.Urgent}"></i>Urgent</span><span><i style="background:${PRIORITY_COLOR.High}"></i>High</span><span><i style="background:${PRIORITY_COLOR.Normal}"></i>Normal</span></div>
      <div class="rd-stats"><div><small>Awaiting</small><b>${waitingRows.length}</b></div><div><small>Urgent</small><b class="red">${urgent}</b></div><div><small>Nearest</small><b>${nearest === null ? "—" : nearest + " km"}</b></div></div>`;
}
// Highlight one waiting request in the list AND on the radar (without redrawing them).
function setHighlight(id) {
    hlId = id;
    document.querySelectorAll(".dl-item").forEach(el => el.classList.toggle("hl", id !== null && String(el.dataset.select) === String(id)));
    document.querySelectorAll("#radarCard [data-id]").forEach(el => el.classList.toggle("sel", id !== null && String(el.dataset.id) === String(id)));
}

/* ---------- Donor card (name, blood type and the rest-period ring) ---------- */
const REST_DAYS = 90;                    // a donor rests about 3 months after a donation
function renderDonorCard() {
    const left = availableAgainOn ? Math.ceil((new Date(availableAgainOn + "T12:00:00") - new Date()) / 86400000) : 0;
    let pct, big, small, line1, line2;
    if (availableAgainOn && left > 0) { pct = Math.max(4, Math.min(100, (REST_DAYS - left) / REST_DAYS * 100)); big = left; small = "days left"; line1 = "Resting after your last donation."; line2 = `Available again ${niceDate(availableAgainOn)}`; }
    else if (profile.available === false) { pct = 0; big = "Off"; small = "paused"; line1 = "Your availability is off."; line2 = "New requests won't reach you."; }
    else { pct = 100; big = "Ready"; small = "to donate"; line1 = "You're available to donate."; line2 = "New requests will reach you."; }
    $("donorCard").innerHTML = `
      <div class="dc-top"><div><span class="dc-kick">DONOR CARD</span><h3>${esc(profile.name || "Blood donor")}</h3><small>Blood donor${profile.location ? " · " + esc(profile.location) : ""}</small></div><span class="dc-blood">${esc(profile.bloodType || "")}</span></div>
      <div class="dc-body"><div class="dc-ring" style="--p:${pct}%;--rc:${pct === 100 && !availableAgainOn ? "#35d6a0" : "#ff6b82"}"><b class="${typeof big === "number" ? "" : "word"}">${esc(big)}<small>${small}</small></b></div><div class="dc-text">${line1}<br><b>${esc(line2)}</b></div></div>`;
}

/* ---------- Details panel (slides in from the right) ---------- */
// Three steps: Received → Accepted (or Declined) → Completed.
function stepperHTML(status) {
    const at = { Pending: 1, Accepted: 2, Declined: 1, Completed: 3 }[status] ?? 1;   // index of the step we are on now
    const names = ["Received", status === "Declined" ? "Declined" : "Accepted", "Completed"];
    return `<div class="dr-stepper">${names.map((name, k) => {
        const done = k < at && !(status === "Declined" && k === 1), cur = k === at;
        const bad = status === "Declined" && k === 1;
        const cls = bad ? "bad" : done ? "done" : cur ? "cur" : "";
        return `<div class="dr-step ${cls}"><i>${bad ? "✕" : done ? "✓" : ""}</i>${name}</div>${k < 2 ? `<span class="dr-line${k < at - 1 ? " done" : ""}"></span>` : ""}`;
    }).join("")}</div>`;
}
function renderDrawer() {
    const drawer = $("drDrawer"), r = readRequests().find(x => String(x.id) === String(selectedRequestId));
    $("drScrim").classList.toggle("show", !!r);
    document.body.classList.toggle("dr-lock", !!r);
    if (!r) { drawer.innerHTML = ""; return; }
    const note = ({
        Pending: ["warn", "Please review the details and accept only if you are comfortable and eligible to donate."],
        Accepted: ["ok", "You accepted this request. Coordinate with the recipient and hospital before arranging any donation."],
        Declined: ["", "You declined this request. No further action is needed."],
        Completed: ["info", "This donation is marked as completed. Thank you for helping!"]
    })[r.status] || ["", ""];
    const fields = [["Blood type", r.bloodType], ["Units", `${r.units} unit${Number(r.units) === 1 ? "" : "s"}`], ["Distance", r.distance || "Not available"], ["Received", r.sentAt], ["Location", r.location || "Not provided", true], ["Hospital", r.hospital || "Not provided", true]];
    // Phone and email only come from the server after the request is accepted.
    if (r.recipientPhone) fields.push(["Phone", r.recipientPhone, true]);
    if (r.recipientEmail) fields.push(["Email", r.recipientEmail, true]);
    const actions = r.status === "Pending"
        ? `<button class="primary-btn" data-accept="${esc(r.id)}">✓ Accept request</button><button class="outline-btn danger-btn" data-decline="${esc(r.id)}">✕ Decline</button>`
        : r.status === "Accepted"
            ? `<button class="primary-btn" data-complete="${esc(r.id)}">✓ Mark completed</button>${BloodChat.buttonHTML(r.id)}`
            : r.status === "Completed" ? BloodChat.buttonHTML(r.id) : "";
    drawer.innerHTML = `
      <div class="dr-dhead"><span class="eyebrow">REQUEST #${esc(r.id)}</span><button class="dr-x" type="button" data-drawer-close aria-label="Close details">×</button></div>
      <div class="dr-who"><span class="request-avatar big">${esc(initialsOf(r))}</span><div><h2>${esc(r.recipientName)}</h2><div class="dr-tags"><span class="blood-tag">${esc(r.bloodType)}</span><span class="priority ${priorityOf(r).toLowerCase()}">${esc(priorityOf(r))} priority</span></div></div></div>
      ${stepperHTML(r.status)}
      <div class="dr-note ${note[0]}">${note[1]}</div>
      <div class="dr-kv">${fields.map(([label, value, wide]) => `<div${wide ? ' class="wide"' : ""}><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join("")}</div>
      ${actions ? `<div class="dr-actions">${actions}</div>` : ""}`;
    BloodChat.refreshBadges();
}

function toast(message) { $("toast").textContent = message; $("toast").classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2800); }
function openDrawer(id) { selectedRequestId = id; renderDrawer(); }
function closeDrawer() { selectedRequestId = null; renderDrawer(); }
function openChat(id) {
    const r = readRequests().find(x => String(x.id) === String(id)); if (!r || !["Accepted", "Completed"].includes(r.status)) return;
    closeDrawer();
    BloodChat.open(r.id, { name: r.recipientName, initials: initialsOf(r), sub: `Blood recipient · ${r.location}`, meta: [["Request", r.id], ["Blood", r.bloodType], ["Units", r.units], ["Priority", priorityOf(r)], ["Hospital", r.hospital]], readOnly: r.status === "Completed" });
}
// PUT /api/requests/{id}/status — the server also adds the "accepted" / "completed" note in the chat.
async function updateStatus(id, status) {
    const r = readRequests().find(x => String(x.id) === String(id)); if (!r) return;
    if (status === "Accepted" && availableAgainOn) { toast(`You donated recently. You can accept requests again from ${niceDate(availableAgainOn)}.`); return; }
    if (status === "Accepted" && !$("availabilityToggle").checked) { toast("Turn on your availability before accepting a request."); return; }
    try { await Api.put(`/api/requests/${encodeURIComponent(id)}/status`, { status }); }
    catch (err) { toast(err.message); return; }
    await loadRequests();
    // Completing a donation starts the 3-month rest → read my availability again.
    if (status === "Completed") loadProfile();
    toast(status === "Accepted" ? "Request accepted. Coordinate through the hospital." : status === "Declined" ? "Request declined." : "Donation marked as completed.");
}

// Changing the filter / search / sort starts again from page 1.
function resetAndRender() { page = 1; renderRequests(); }
document.querySelectorAll(".dl-chip").forEach(chip => chip.addEventListener("click", () => { sortMode = chip.dataset.sort; resetAndRender(); }));
$("searchInput").addEventListener("input", resetAndRender);
$("clearFilters").addEventListener("click", () => { $("searchInput").value = ""; activeFilter = "All"; resetAndRender(); });
$("pager").addEventListener("click", e => {
    const btn = e.target.closest("[data-page]"); if (!btn || btn.disabled) return;
    page = Number(btn.dataset.page); renderRequests();
    $("requestList").scrollIntoView({ behavior: "smooth", block: "nearest" });
});

// Status dropdown: open / close / choose.
function setMenu(open) { $("statusMenu").hidden = !open; $("statusDd").classList.toggle("open", open); $("statusBtn").setAttribute("aria-expanded", String(open)); }
$("statusBtn").addEventListener("click", e => { e.stopPropagation(); setMenu($("statusMenu").hidden); });
$("statusMenu").addEventListener("click", e => {
    const opt = e.target.closest("[data-status]"); if (!opt) return;
    activeFilter = opt.dataset.status; setMenu(false); resetAndRender();
});
document.addEventListener("click", e => { if (!$("statusDd").contains(e.target)) setMenu(false); });

// List: Accept / Decline / Details buttons, or click the card to open the details panel.
$("requestList").addEventListener("click", e => {
    const accept = e.target.closest("[data-accept]"), decline = e.target.closest("[data-decline]");
    if (accept) return updateStatus(accept.dataset.accept, "Accepted");
    if (decline) return updateStatus(decline.dataset.decline, "Declined");
    const card = e.target.closest("[data-select]"); if (card) openDrawer(card.dataset.select);
});
$("requestList").addEventListener("keydown", e => {
    const card = e.target.closest("[data-select]");
    if (card && e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDrawer(card.dataset.select); }
});
// Hover a waiting request → its pin lights up on the radar (and the other way round).
$("requestList").addEventListener("mouseover", e => { const card = e.target.closest(".dl-item.waiting"); if (card && String(card.dataset.select) !== String(hlId)) setHighlight(card.dataset.select); });
$("radarCard").addEventListener("mouseover", e => { const pin = e.target.closest(".rd-pin"); if (pin && String(pin.dataset.id) !== String(hlId)) setHighlight(pin.dataset.id); });
$("radarCard").addEventListener("click", e => { const pin = e.target.closest(".rd-pin"); if (pin) openDrawer(pin.dataset.id); });

// Details panel buttons.
$("drDrawer").addEventListener("click", e => {
    const accept = e.target.closest("[data-accept]"), decline = e.target.closest("[data-decline]"), complete = e.target.closest("[data-complete]"), chat = e.target.closest("[data-chat]");
    if (e.target.closest("[data-drawer-close]")) closeDrawer();
    if (chat) openChat(chat.dataset.chat);
    if (accept) updateStatus(accept.dataset.accept, "Accepted");
    if (decline) updateStatus(decline.dataset.decline, "Declined");
    if (complete) updateStatus(complete.dataset.complete, "Completed");
});
$("drScrim").addEventListener("click", closeDrawer);
document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!$("statusMenu").hidden) setMenu(false); else if (selectedRequestId) closeDrawer();
});

/* Availability is saved on the server (PUT /api/profile/availability).
   After a donation the donor rests for 3 months: the switch is locked until "availableAgainOn". */
let availableAgainOn = "";
function niceDate(ymd) { return new Date(ymd + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); }
function renderAvailability() {
    const available = $("availabilityToggle").checked;
    $("availabilityToggle").disabled = !!availableAgainOn;
    $("availabilityText").textContent = availableAgainOn ? `Resting after your donation · available again on ${niceDate(availableAgainOn)}`
        : available ? "Available to donate" : "Not available right now";
    $("availabilityToggle").closest(".availability").classList.toggle("unavailable", !available);
}
// Read my profile (availability, name, blood type) and refresh the switch + the donor card.
function applyProfile(p) {
    profile = p || {};
    availableAgainOn = profile.availableAgainOn || "";
    $("availabilityToggle").checked = !!profile.available;
    renderAvailability(); renderDonorCard();
}
function loadProfile() { return Api.get("/api/profile").then(applyProfile).catch(() => { }); }
$("availabilityToggle").addEventListener("change", async () => {
    const available = $("availabilityToggle").checked;
    renderAvailability();
    try {
        await Api.put("/api/profile/availability", { available });
        profile.available = available; renderDonorCard();
        toast(available ? "Your status is now available." : "Your status is now unavailable.");
    } catch (err) {
        $("availabilityToggle").checked = !available; renderAvailability(); toast(err.message);
    }
});

// Start: read my profile and my requests from the server.
loadProfile();
renderAvailability();
renderDonorCard();
renderRequests();
loadRequests();

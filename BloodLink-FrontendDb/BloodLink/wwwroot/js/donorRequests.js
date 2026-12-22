const $ = id => document.getElementById(id);
Api.requireLogin(["Donor"]);

/* Requests come from the server: GET /api/requests/received (Controllers/RequestsController.cs) */
let requests = [];
let activeFilter = "All";
let selectedRequestId = null;   // the request shown in the side drawer
let drawerClosed = false;       // true after the donor pressed ×, so we do not reopen it by ourselves
let page = 1;
const PAGE_SIZE = 6;            // rows per page in the table
BloodChat.init({ me: "donor" });

function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function readRequests() { return requests; }
// On wide screens the drawer sits next to the table; on small screens it slides up from the bottom.
function isWide() { return window.matchMedia("(min-width: 981px)").matches; }
function initialsOf(r) { return r.initials || String(r.recipientName || "?").split(" ").map(n => n[0]).join("").slice(0, 2); }
async function loadRequests() {
    try { requests = await Api.get("/api/requests/received"); }
    catch (err) { toast(err.message); }
    renderRequests();
}
function statusClass(status) { return ({ Pending: "pending", Accepted: "accepted", Declined: "declined", Completed: "completed" })[status] || "pending"; }
function statusLabel(status) { return ({ Pending: "Awaiting", Accepted: "Accepted", Declined: "Declined", Completed: "Completed" })[status] || status; }
function priorityOf(r) { return r.priority || "Normal"; }

// Top numbers + the counters inside the filter tabs.
function renderSummary(rows) {
    const count = s => rows.filter(r => r.status === s).length;
    $("totalCount").textContent = rows.length;
    $("pendingCount").textContent = count("Pending");
    $("acceptedCount").textContent = count("Accepted");
    $("declinedCount").textContent = count("Declined");
    $("completedCount").textContent = count("Completed");
    $("allTabCount").textContent = rows.length;
    document.querySelectorAll(".tab[data-filter]").forEach(tab => {
        const filter = tab.dataset.filter;
        let badge = tab.querySelector(".tab-count");
        if (filter !== "All" && !badge) { badge = document.createElement("span"); badge.className = "tab-count"; tab.appendChild(badge); }
        if (filter !== "All" && badge) badge.textContent = count(filter);
    });
}

// animate = false when only the selected row changed (so the table does not "re-enter" on every click).
function renderRequests(animate = true) {
    const all = readRequests(); renderSummary(all);
    const q = $("searchInput").value.trim().toLowerCase();
    const rows = all.filter(r => (activeFilter === "All" || r.status === activeFilter) && (!q || [r.recipientName, r.id, r.location, r.bloodType, r.hospital].some(v => String(v || "").toLowerCase().includes(q))));
    const sort = $("sortSelect").value;
    const rank = r => ({ Urgent: 0, High: 1, Normal: 2 }[r.priority] ?? 3);
    rows.sort((a, b) => sort === "urgent" ? rank(a) - rank(b) : sort === "newest" ? new Date(b.dateValue) - new Date(a.dateValue) : new Date(a.dateValue) - new Date(b.dateValue));

    // Pagination: show PAGE_SIZE rows at a time.
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page > pages) page = pages;
    const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    // Which request does the drawer show? Keep the selected one while it is still in the list;
    // otherwise (wide screens only) open the first row of this page.
    if (!rows.some(r => String(r.id) === String(selectedRequestId))) selectedRequestId = null;
    if (!selectedRequestId && isWide() && !drawerClosed && pageRows.length) selectedRequestId = pageRows[0].id;

    $("requestList").classList.toggle("no-anim", !animate);
    $("requestList").innerHTML = pageRows.map((r, i) => `
    <tr class="dr-row${String(r.id) === String(selectedRequestId) ? " selected" : ""}${r.status === "Pending" ? " is-pending" : ""}" data-select="${esc(r.id)}" tabindex="0" style="--i:${i}">
      <td data-label="Requester"><div class="dr-name"><span class="request-avatar">${esc(initialsOf(r))}</span><span><b>${esc(r.recipientName)}</b><small>#${esc(r.id)} · ${esc(r.sentAt)}</small></span>${["Accepted", "Completed"].includes(r.status) ? `<span class="chat-badge" data-chat-badge="${esc(r.id)}" hidden></span>` : ""}</div></td>
      <td data-label="Blood"><span class="blood-tag">${esc(r.bloodType)}</span></td>
      <td data-label="Priority"><span class="priority ${priorityOf(r).toLowerCase()}">${esc(priorityOf(r))}</span></td>
      <td data-label="Status"><span class="status ${statusClass(r.status)}">${statusLabel(r.status)}</span></td>
      <td data-label="Distance" class="dr-dist">${esc(r.distance || "—")}</td>
    </tr>`).join("");

    $("emptyState").classList.toggle("hidden", rows.length > 0);
    $("drTable").classList.toggle("hidden", rows.length === 0);
    renderPager(pages, rows.length);
    document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.filter === activeFilter));
    renderDrawer();
    BloodChat.refreshBadges();
}

// Page buttons under the table (hidden when everything fits on one page).
function renderPager(pages, total) {
    const el = $("pager");
    el.classList.toggle("hidden", pages <= 1);
    if (pages <= 1) { el.innerHTML = ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(total, page * PAGE_SIZE);
    el.innerHTML = `<span class="dr-pager-info">Showing ${from}–${to} of ${total}</span><div class="dr-pager-nav">
      <button class="dr-pager-btn" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
      ${Array.from({ length: pages }, (_, i) => `<button class="dr-pager-btn${i + 1 === page ? " active" : ""}" data-page="${i + 1}">${i + 1}</button>`).join("")}
      <button class="dr-pager-btn" data-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="Next page">›</button></div>`;
}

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

// The side drawer: all the details + the buttons for the selected request.
function renderDrawer() {
    const drawer = $("drDrawer"), r = readRequests().find(x => String(x.id) === String(selectedRequestId));
    $("drBody").classList.toggle("has-drawer", !!r);
    $("drScrim").classList.toggle("show", !!r);
    document.body.classList.toggle("dr-lock", !!r && !isWide());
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
}

function toast(message) { $("toast").textContent = message; $("toast").classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2800); }
function selectRequest(id) { selectedRequestId = id; drawerClosed = false; renderRequests(false); }
function closeDrawer() { selectedRequestId = null; drawerClosed = true; renderRequests(false); }
function openChat(id) {
    const r = readRequests().find(x => String(x.id) === String(id)); if (!r || !["Accepted", "Completed"].includes(r.status)) return;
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
    if (status === "Completed") Api.get("/api/profile").then(p => { availableAgainOn = p.availableAgainOn || ""; $("availabilityToggle").checked = !!p.available; renderAvailability(); }).catch(() => { });
    toast(status === "Accepted" ? "Request accepted. Coordinate through the hospital." : status === "Declined" ? "Request declined." : "Donation marked as completed.");
}
// Changing the filter / search / sort starts again from page 1.
function resetAndRender() { page = 1; selectedRequestId = null; renderRequests(); }
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => { activeFilter = tab.dataset.filter; resetAndRender(); }));
$("searchInput").addEventListener("input", resetAndRender);
$("sortSelect").addEventListener("change", resetAndRender);
$("clearFilters").addEventListener("click", () => { $("searchInput").value = ""; activeFilter = "All"; resetAndRender(); });
$("pager").addEventListener("click", e => {
    const btn = e.target.closest("[data-page]"); if (!btn || btn.disabled) return;
    page = Number(btn.dataset.page); selectedRequestId = null; renderRequests();
});
$("requestList").addEventListener("click", e => { const row = e.target.closest("[data-select]"); if (row) selectRequest(row.dataset.select); });
$("requestList").addEventListener("keydown", e => {
    const row = e.target.closest("[data-select]");
    if (row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); selectRequest(row.dataset.select); }
});
$("drDrawer").addEventListener("click", e => {
    const accept = e.target.closest("[data-accept]"), decline = e.target.closest("[data-decline]"), complete = e.target.closest("[data-complete]"), chat = e.target.closest("[data-chat]");
    if (e.target.closest("[data-drawer-close]")) closeDrawer();
    if (chat) openChat(chat.dataset.chat);
    if (accept) updateStatus(accept.dataset.accept, "Accepted");
    if (decline) updateStatus(decline.dataset.decline, "Declined");
    if (complete) updateStatus(complete.dataset.complete, "Completed");
});
$("drScrim").addEventListener("click", closeDrawer);
document.addEventListener("keydown", e => { if (e.key === "Escape" && selectedRequestId && !isWide()) closeDrawer(); });
// Resizing across the 980px line: a drawer that was auto-opened on desktop should not cover a phone screen.
window.matchMedia("(min-width: 981px)").addEventListener("change", () => { if (!isWide()) selectedRequestId = null; renderRequests(false); });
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
$("availabilityToggle").addEventListener("change", async () => {
    const available = $("availabilityToggle").checked;
    renderAvailability();
    try {
        await Api.put("/api/profile/availability", { available });
        toast(available ? "Your status is now available." : "Your status is now unavailable.");
    } catch (err) {
        $("availabilityToggle").checked = !available; renderAvailability(); toast(err.message);
    }
});

// Start: read my availability and my requests from the server.
Api.get("/api/profile").then(p => { availableAgainOn = p.availableAgainOn || ""; $("availabilityToggle").checked = !!p.available; renderAvailability(); }).catch(() => { });
renderAvailability();
renderRequests();
loadRequests();
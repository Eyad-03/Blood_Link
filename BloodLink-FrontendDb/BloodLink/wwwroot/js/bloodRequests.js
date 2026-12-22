const $ = id => document.getElementById(id);
/* The page buttons live in <div id="pager"> (Views/Recipient/Requests.cshtml).
   If the page does not have it yet (for example the view was not rebuilt), create it so the list still works. */
if (!$("pager")) {
    const pagerBox = document.createElement("div");
    pagerBox.id = "pager";
    pagerBox.className = "pager hidden";
    $("requestList").after(pagerBox);
}
Api.requireLogin(["Recipient"]);

/* Requests come from the server: GET /api/requests/sent (Controllers/Api/RequestsController.cs) */
let requests = [];
let activeFilter = "All";
let selectedRequestId = null;      // the request shown in the details panel
/* Pagination: show only 4 requests per page, the rest go to the next pages */
const PAGE_SIZE = 4;
let currentPage = 1;
BloodChat.init({ me: "recipient" });

function escapeHTML(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function readRequests() { return requests; }
async function loadRequests() {
    try { requests = await Api.get("/api/requests/sent"); }
    catch (err) { showToast(err.message); }
    renderRequests();
}
function statusClass(status) { return ({ Pending: "pending", Accepted: "accepted", Declined: "declined", Completed: "completed" })[status] || "pending"; }
function statusLabel(status) { return ({ Pending: "Waiting for response", Accepted: "Request accepted", Declined: "Request declined", Completed: "Donation completed" })[status] || status; }
function shortStatus(status) { return ({ Pending: "Pending", Accepted: "Accepted", Declined: "Declined", Completed: "Completed" })[status] || status; }
function initialsOf(r) { return escapeHTML(r.donorInitials || String(r.donorName || "?").split(" ").map(n => n[0]).join("").slice(0, 2)); }

/* The 3-step progress line: Sent -> Accepted (or Declined) -> Completed */
function stepperHTML(status) {
    const at = { Pending: 0, Accepted: 1, Declined: 1, Completed: 2 }[status] ?? 0;
    const names = ["Sent", status === "Declined" ? "Declined" : "Accepted", "Completed"];
    return `<div class="rq-steps">` + names.map((name, i) => {
        let state = "";
        if (status === "Declined" && i === 1) state = "bad";
        else if (status === "Completed" || i < at) state = "done";
        else if (i === at) state = "cur";
        const mark = state === "done" ? "✓" : state === "bad" ? "✕" : "";
        const line = i < 2 ? `<span class="rq-line ${status !== "Declined" && (status === "Completed" || i < at) ? "done" : ""}"></span>` : "";
        return `<span class="rq-step ${state}"><i>${mark}</i>${name}</span>${line}`;
    }).join("") + `</div>`;
}

function renderRequests() {
    const all = readRequests();
    /* the number next to each tab (All, Pending, ...) */
    document.querySelectorAll("[data-rq-count]").forEach(el => {
        el.textContent = el.dataset.rqCount === "All" ? all.length : all.filter(r => r.status === el.dataset.rqCount).length;
    });
    const query = $("searchInput").value.trim().toLowerCase();
    let rows = all.filter(r => (activeFilter === "All" || r.status === activeFilter) && (!query || [r.donorName, r.id, r.location, r.bloodType].some(v => String(v || "").toLowerCase().includes(query))));
    rows.sort((a, b) => $("sortSelect").value === "newest" ? new Date(b.dateValue) - new Date(a.dateValue) : new Date(a.dateValue) - new Date(b.dateValue));
    /* How many pages do we need? Keep the current page inside 1..totalPages */
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);   // only the 4 requests of this page
    /* If nothing is selected (or the selected one is filtered out), select the first request of this page */
    if (!rows.some(r => r.id === selectedRequestId)) selectedRequestId = pageRows[0]?.id ?? null;

    $("requestList").innerHTML = pageRows.map((r, index) => `
    <button type="button" class="rq-item ${r.id === selectedRequestId ? "on" : ""}" data-select="${escapeHTML(r.id)}" style="animation-delay:${Math.min(index * 60, 240)}ms">
      <span class="rq-av">${initialsOf(r)}</span>
      <span class="rq-item-main"><b>${escapeHTML(r.donorName)}</b><small>#${escapeHTML(r.id)} · ${escapeHTML(r.sentAt)} · ${escapeHTML(r.bloodType)}</small></span>
      <span class="rq-item-side"><span class="rq-pill ${statusClass(r.status)}">${shortStatus(r.status)}</span><span class="chat-badge" data-chat-badge="${escapeHTML(r.id)}" hidden></span></span>
    </button>`).join("");
    $("emptyState").classList.toggle("hidden", rows.length > 0);
    $("requestList").classList.toggle("hidden", rows.length === 0);
    document.querySelectorAll(".rq-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.filter === activeFilter));
    renderPager(rows.length, totalPages, start, pageRows.length);
    renderPanel();
    BloodChat.refreshBadges();
}

/* The details panel (right side) for the selected request */
function renderPanel() {
    const panel = $("detailPanel");
    const r = readRequests().find(x => x.id === selectedRequestId);
    if (!r) {
        panel.innerHTML = `<div class="rq-panel-empty"><span>🩸</span><b>No request selected</b><p>Choose a request from the list to see its progress and details.</p></div>`;
        $("rqGrid").classList.remove("show-panel");
        return;
    }
    const priority = String(r.priority || "Normal");
    const fields = [["Request ID", `#${r.id}`], ["Distance", r.distance || "Not available"], ["Date sent", r.sentAt], ["Location", r.location], ["Blood type", r.bloodType], ["Priority", priority], ["Hospital", r.hospital || "Not chosen"], ["Status", statusLabel(r.status)]];
    const notes = {
        Pending: "Your request has been sent. The donor has not responded yet. You can wait for their reply or send requests to other available donors.",
        Accepted: "The donor accepted your request. Contact them to coordinate safely through the hospital. Do not treat acceptance as confirmation that a donation has taken place.",
        Declined: "The donor declined this request. You can return to the donor map and contact another eligible donor.",
        Completed: "This request has been marked as completed. Follow up with the medical facility for official documentation."
    };
    panel.innerHTML = `
      <div class="rq-panel-glow" aria-hidden="true"></div>
      <div class="rq-ph">
        <button type="button" class="rq-back" data-panel-close>← Back to list</button>
        <span class="rq-av rq-av-lg">${initialsOf(r)}</span>
        <div class="rq-ph-text">
          <h2>${escapeHTML(r.donorName)}</h2>
          <div class="rq-badges"><span class="blood-tag">${escapeHTML(r.bloodType)}</span><span class="priority ${escapeHTML(priority.toLowerCase())}">${escapeHTML(priority)} priority</span><span class="rq-pill ${statusClass(r.status)}">${shortStatus(r.status)}</span></div>
        </div>
      </div>
      <div class="rq-progress"><h3>Request progress</h3>${stepperHTML(r.status)}</div>
      <div class="rq-info">${fields.map(([label, value]) => `<div><small>${escapeHTML(label)}</small><b>${escapeHTML(value)}</b></div>`).join("")}</div>
      <div class="rq-msg ${statusClass(r.status)}">${notes[r.status] || ""}</div>
      <div class="rq-actions">
        ${r.status === "Accepted" ? `<button type="button" class="rq-btn red" data-contact="${escapeHTML(r.id)}">☎ Contact donor</button>` : ""}
        ${r.status === "Accepted" || r.status === "Completed" ? BloodChat.buttonHTML(r.id) : ""}
        ${r.status === "Declined" || r.status === "Pending" ? `<a class="rq-btn line" href="/Donor/Search">Find another donor</a>` : ""}
        ${r.status === "Accepted" ? `<button type="button" class="rq-btn soft push" data-complete="${escapeHTML(r.id)}">Mark as completed ✓</button>` : ""}
      </div>`;
}

/* Draws the page buttons under the list (hidden when everything fits in one page) */
function renderPager(total, totalPages, start, shown) {
    const pager = $("pager");
    if (total <= PAGE_SIZE) { pager.classList.add("hidden"); pager.innerHTML = ""; return; }
    // page numbers: always 1 and last, plus the pages around the current one, "…" for the gaps
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) pages.push(i);
        else if (pages[pages.length - 1] !== "…") pages.push("…");
    }
    pager.innerHTML = `
      <span class="pager-info">Showing ${start + 1}–${start + shown} of ${total}</span>
      <nav class="pager-nav" aria-label="Requests pages">
        <button type="button" class="pager-btn pager-arrow" data-page="${currentPage - 1}" ${currentPage === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
        ${pages.map(p => p === "…" ? `<span class="pager-gap">…</span>` : `<button type="button" class="pager-btn${p === currentPage ? " active" : ""}" data-page="${p}" ${p === currentPage ? 'aria-current="page"' : ""}>${p}</button>`).join("")}
        <button type="button" class="pager-btn pager-arrow" data-page="${currentPage + 1}" ${currentPage === totalPages ? "disabled" : ""} aria-label="Next page">›</button>
      </nav>`;
    pager.classList.remove("hidden");
}
/* Any change in filter / search / sort starts again from page 1 */
function resetAndRender() { currentPage = 1; selectedRequestId = null; renderRequests(); }
function showToast(message) { $("toast").textContent = message; $("toast").classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => $("toast").classList.remove("show"), 3000); }

function openContact(id) {
    const r = readRequests().find(x => x.id === id);
    if (!r) return;
    if (r.status !== "Accepted") { showToast("Contact details are available after the donor accepts your request."); return; }
    $("contactAvatar").textContent = r.donorInitials || r.donorName.split(" ").map(n => n[0]).join("").slice(0, 2);
    $("contactTitle").textContent = r.donorName;
    $("contactSubtitle").textContent = "The donor accepted your request. You can use the details below to coordinate safely.";
    $("contactEmail").textContent = r.donorEmail || "Not provided";
    $("contactPhone").textContent = r.donorPhone || "Not provided";
    $("contactLocation").textContent = r.location || "Not provided";
    $("contactModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
}
document.querySelectorAll("[data-copy]").forEach(btn => btn.addEventListener("click", async () => {
    const value = $(btn.dataset.copy).textContent;
    if (!value || value === "Not provided" || value === "—") { showToast("This contact detail is not available."); return; }
    try {
        await navigator.clipboard.writeText(value);
        showToast("Copied to clipboard.");
    } catch {
        const temp = document.createElement("textarea"); temp.value = value; document.body.appendChild(temp); temp.select();
        const copied = document.execCommand("copy"); temp.remove();
        showToast(copied ? "Copied to clipboard." : "Unable to copy this detail.");
    }
}));

function openChat(id) {
    const r = readRequests().find(x => x.id === id); if (!r || !["Accepted", "Completed"].includes(r.status)) return;
    closeModal("contactModal");
    BloodChat.open(r.id, { name: r.donorName, initials: (r.donorInitials || r.donorName.split(" ").map(n => n[0]).join("").slice(0, 2)), sub: `Blood donor · ${r.location}`, meta: [["Request", r.id], ["Blood", r.bloodType], ["Distance", r.distance]], readOnly: r.status === "Completed" });
}
function closeModal(id) { $(id).classList.add("hidden"); document.body.style.overflow = ""; }
document.querySelectorAll(".rq-tab").forEach(tab => tab.addEventListener("click", () => { activeFilter = tab.dataset.filter; resetAndRender(); }));
$("searchInput").addEventListener("input", resetAndRender);
$("sortSelect").addEventListener("change", resetAndRender);
$("clearFilters").addEventListener("click", () => { $("searchInput").value = ""; activeFilter = "All"; resetAndRender(); });
/* Click on a page button: go to that page (its first request gets selected) */
$("pager").addEventListener("click", e => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    selectedRequestId = null;
    renderRequests();
});
/* Click on a request in the list: show it in the panel (on phones the panel replaces the list) */
$("requestList").addEventListener("click", e => {
    const item = e.target.closest("[data-select]");
    if (!item) return;
    selectedRequestId = item.dataset.select;
    renderRequests();
    $("rqGrid").classList.add("show-panel");
    if (window.matchMedia("(max-width: 980px)").matches) $("rqGrid").scrollIntoView({ behavior: "smooth", block: "start" });
});
/* Buttons inside the details panel */
$("detailPanel").addEventListener("click", async e => {
    const contact = e.target.closest("[data-contact]"), chat = e.target.closest("[data-chat]"), complete = e.target.closest("[data-complete]"), back = e.target.closest("[data-panel-close]");
    if (back) { $("rqGrid").classList.remove("show-panel"); return; }
    if (contact) openContact(contact.dataset.contact);
    if (chat) openChat(chat.dataset.chat);
    if (complete) {
        const r = readRequests().find(x => x.id === complete.dataset.complete); if (!r || r.status !== "Accepted") return;
        try { await Api.put(`/api/requests/${encodeURIComponent(r.id)}/status`, { status: "Completed" }); }
        catch (err) { showToast(err.message); return; }
        await loadRequests(); showToast("Request marked as completed.");
    }
});
document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
$("contactModal").addEventListener("click", e => { if (e.target === $("contactModal")) closeModal("contactModal"); });
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(m => closeModal(m.id)); });
$("emergencyInfo").addEventListener("click", e => { e.preventDefault(); showToast("For emergencies, contact your hospital or local emergency services immediately."); });
loadRequests();


/* Motion polish: sticky-glass header */
(() => {
    const header = document.querySelector(".topbar");
    const updateHeader = () => {
        if (header) header.classList.toggle("scrolled", window.scrollY > 8);
    };
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
})();

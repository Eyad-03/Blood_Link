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
let selectedRequestId = null;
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
function formatBloodType(type) { return escapeHTML(type); }
function renderSummary(rows) {
    $("totalCount").textContent = rows.length;
    $("pendingCount").textContent = rows.filter(r => r.status === "Pending").length;
    $("acceptedCount").textContent = rows.filter(r => r.status === "Accepted").length;
    $("completedCount").textContent = rows.filter(r => r.status === "Completed").length;
    $("allTabCount").textContent = rows.length;
}
function renderRequests() {
    const all = readRequests();
    renderSummary(all);
    const query = $("searchInput").value.trim().toLowerCase();
    let rows = all.filter(r => (activeFilter === "All" || r.status === activeFilter) && (!query || [r.donorName, r.id, r.location, r.bloodType].some(v => String(v || "").toLowerCase().includes(query))));
    rows.sort((a, b) => $("sortSelect").value === "newest" ? new Date(b.dateValue) - new Date(a.dateValue) : new Date(a.dateValue) - new Date(b.dateValue));
    $("visibleCount").textContent = rows.length;
    /* How many pages do we need? Keep the current page inside 1..totalPages */
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);   // only the 4 requests of this page
    $("requestList").innerHTML = pageRows.map((r, index) =>`
    <article class="request-card" style="animation-delay:${Math.min(index * 70, 350)}ms">
      <div class="request-main">
        <div class="donor-avatar">${escapeHTML(r.donorInitials || r.donorName.split(" ").map(n => n[0]).join("").slice(0, 2))}</div>
        <div class="request-info">
          <div class="request-title-row"><h3>${escapeHTML(r.donorName)}</h3><span class="blood-tag">${formatBloodType(r.bloodType)}</span><span class="priority ${escapeHTML(String(r.priority || "Normal").toLowerCase())}">${escapeHTML(r.priority || "Normal")} priority</span></div>
          <p>Request ID: ${escapeHTML(r.id)} · Sent ${escapeHTML(r.sentAt)}</p>
          <div class="request-meta"><span>⌖ ${escapeHTML(r.location)}</span><span>↗ <b>${escapeHTML(r.distance || "Location shared")}</b></span><span>▣ ${escapeHTML(r.id)}</span></div>
        </div>
      </div>
      <div class="request-side">
        <span class="status ${statusClass(r.status)}">${statusLabel(r.status)}</span>
        <div class="request-actions"><button class="small-btn" data-details="${escapeHTML(r.id)}">View details</button>${r.status === "Accepted" ? `<button class="small-btn contact" data-contact="${escapeHTML(r.id)}">Contact donor</button>${BloodChat.buttonHTML(r.id)}` : r.status === "Completed" ? BloodChat.buttonHTML(r.id) : ""}</div>
      </div>
    </article>`).join("");
    $("emptyState").classList.toggle("hidden", rows.length > 0);
    $("requestList").classList.toggle("hidden", rows.length === 0);
    document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.filter === activeFilter));
    renderPager(rows.length, totalPages, start, pageRows.length);
    BloodChat.refreshBadges();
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
function resetAndRender() { currentPage = 1; renderRequests(); }
function showToast(message) { $("toast").textContent = message; $("toast").classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => $("toast").classList.remove("show"), 3000); }
function openDetails(id) {
    const r = readRequests().find(x => x.id === id); if (!r) return; selectedRequestId = id;
    $("detailsTitle").textContent = `Request ${r.id}`;
    const fields = [["Donor", r.donorName], ["Blood type", r.bloodType], ["Request status", statusLabel(r.status)], ["Priority", r.priority || "Normal"], ["Location", r.location], ["Distance", r.distance || "Not available"], ["Hospital", r.hospital || "Not chosen"], ["Date sent", r.sentAt]];
    $("detailsContent").innerHTML = `<div class="detail-grid">${fields.map(([label, value]) => `<div class="detail-item"><small>${escapeHTML(label)}</small><b>${escapeHTML(value)}</b></div>`).join("")}</div><div class="detail-note">${r.status === "Pending" ? "Your request has been sent. The donor has not responded yet. You can wait for their reply or send requests to other available donors." : r.status === "Accepted" ? "The donor accepted your request. Contact them to coordinate safely through the hospital. Do not treat acceptance as confirmation that a donation has taken place." : r.status === "Declined" ? "The donor declined this request. You can return to the donor map and contact another eligible donor." : "This request has been marked as completed. Follow up with the medical facility for official documentation."}</div>`;
    $("completeBtn").classList.toggle("hidden", r.status !== "Accepted");
    $("completeBtn").textContent = "Mark donation as completed";
    $("detailsModal").classList.remove("hidden"); document.body.style.overflow = "hidden";
}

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
    closeModal("detailsModal"); closeModal("contactModal");
    BloodChat.open(r.id, { name: r.donorName, initials: (r.donorInitials || r.donorName.split(" ").map(n => n[0]).join("").slice(0, 2)), sub: `Blood donor · ${r.location}`, meta: [["Request", r.id], ["Blood", r.bloodType], ["Distance", r.distance]], readOnly: r.status === "Completed" });
}
function closeModal(id) { $(id).classList.add("hidden"); document.body.style.overflow = ""; }
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => { activeFilter = tab.dataset.filter; resetAndRender(); }));
$("searchInput").addEventListener("input", resetAndRender);
$("sortSelect").addEventListener("change", resetAndRender);
$("clearFilters").addEventListener("click", () => { $("searchInput").value = ""; activeFilter = "All"; resetAndRender(); });
/* Click on a page button: go to that page and scroll back to the top of the list */
$("pager").addEventListener("click", e => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    renderRequests();
    $("requestList").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("requestList").addEventListener("click", e => {
    const details = e.target.closest("[data-details]"), contact = e.target.closest("[data-contact]"), chat = e.target.closest("[data-chat]");
    if (details) openDetails(details.dataset.details);
    if (contact) { openContact(contact.dataset.contact); }
    if (chat) openChat(chat.dataset.chat);
});
$("completeBtn").addEventListener("click", async () => {
    const r = readRequests().find(x => x.id === selectedRequestId); if (!r || r.status !== "Accepted") return;
    try { await Api.put(`/api/requests/${encodeURIComponent(r.id)}/status`, { status: "Completed" }); }
    catch (err) { showToast(err.message); return; }
    closeModal("detailsModal"); await loadRequests(); showToast("Request marked as completed.");
});
document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
$("detailsModal").addEventListener("click", e => { if (e.target === $("detailsModal")) closeModal("detailsModal"); });
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(m => closeModal(m.id)); });
$("findDonorsBtn")?.addEventListener("click", e => { e.preventDefault(); window.location.href = "/Donor/Search"; });
$("emergencyInfo").addEventListener("click", e => { e.preventDefault(); showToast("For emergencies, contact your hospital or local emergency services immediately."); });
renderRequests();
loadRequests();


/* Motion polish: sticky-glass header, accessible reveal, and keyboard-friendly modals */
(() => {
    const header = document.querySelector(".topbar");
    const updateHeader = () => {
        if (header) header.classList.toggle("scrolled", window.scrollY > 8);
    };
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduceMotion && "IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-visible");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        document.querySelectorAll(".summary-card, .side-column > section").forEach((item, index) => {
            item.classList.add("motion-ready");
            item.style.setProperty("--motion-delay", `${Math.min(index * 65, 260)}ms`);
            observer.observe(item);
        });
    }

    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
        backdrop.addEventListener("transitionend", () => { });
    });
})();
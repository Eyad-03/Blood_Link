const $ = id => document.getElementById(id);
Api.requireLogin(["Donor"]);

/* Requests come from the server: GET /api/requests/received (Controllers/RequestsController.cs) */
let requests = [];
let profile = {};               // my profile: name, blood type, city, availability (GET /api/profile)
let activeFilter = "All";       // status chosen in the tabs
let sortMode = "nearest";       // nearest | urgent | newest
let selectedRequestId = null;   // the request shown in the details panel
let loadState = "loading";      // loading | ok | failed
let saving = false;             // true while an answer is being saved, so a double click counts once
let radarId = null;             // the request that is open in the "Requests near me" pop up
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
function statusLabel(status) { return ({ Pending: "Waiting", Accepted: "Accepted", Declined: "Declined", Completed: "Completed" })[status] || status; }
const DROP = '<svg viewBox="0 0 200 256" aria-hidden="true"><path d="M100 6C76 52 18 108 18 164a82 82 0 0 0 164 0C182 108 124 52 100 6Z"/></svg>';
function plural(n, word) { return `${n} ${word}${Number(n) === 1 ? "" : "s"}`; }

async function loadRequests() {
    try { requests = await Api.get("/api/requests/received"); loadState = "ok"; }
    catch (err) { if (loadState !== "ok") loadState = "failed"; toast(err.message); }
    renderRequests();
}

// The order of the list: requests that wait for me come first, then nearest / most urgent / newest.
function sortedRows(rows) {
    const rank = r => ({ Urgent: 0, High: 1, Normal: 2 }[r.priority] ?? 3);
    const km = r => Number.isNaN(kmOf(r)) ? Infinity : kmOf(r);
    const done = r => r.status === "Pending" ? 0 : 1;
    return [...rows].sort((a, b) => done(a) - done(b) || (sortMode === "urgent" ? rank(a) - rank(b) || km(a) - km(b)
        : sortMode === "newest" ? new Date(b.dateValue) - new Date(a.dateValue) : km(a) - km(b)));
}

// The summary numbers + the counters on the tabs.
function renderSummary(rows) {
    const count = s => rows.filter(r => r.status === s).length;
    $("totalCount").textContent = rows.length;
    $("pendingCount").textContent = count("Pending");
    $("acceptedCount").textContent = count("Accepted");
    $("completedCount").textContent = count("Completed");
    $("cntAll").textContent = rows.length;
    ["Pending", "Accepted", "Completed", "Declined"].forEach(s => $("cnt" + s).textContent = count(s));
}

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
    <article class="rq-row ${statusClass(r.status)}${waiting ? " waiting" : ""}" data-select="${esc(r.id)}">
      <b class="rq-type">${esc(r.bloodType)}</b>
      <div class="rq-who">
        <h3>${esc(r.recipientName)}<span class="rq-tag ${statusClass(r.status)}">${statusLabel(r.status)}</span>${waiting && priorityOf(r) !== "Normal" ? `<span class="rq-tag urgent">${esc(priorityOf(r))}</span>` : ""}${["Accepted", "Completed"].includes(r.status) ? `<span class="chat-badge" data-chat-badge="${esc(r.id)}" hidden></span>` : ""}</h3>
        <p>${esc([r.hospital || r.location, plural(r.units, "unit"), r.sentAt].filter(Boolean).join(", "))}</p>
      </div>
      <div class="rq-km">${Number.isNaN(km) ? "<span>Distance unknown</span>" : `<b>${km} km</b><span>from you</span>`}</div>
      <button class="rq-btn${waiting ? " main" : ""}" type="button" aria-label="${waiting ? "Answer" : "Details of"} ${esc(r.recipientName)}">${waiting ? "Answer" : "Details"}</button>
    </article>`;
    }).join("");

    // Nothing to show: say why (no requests at all, an empty tab, or a search without results).
    const filtered = activeFilter !== "All" || !!q;
    $("emptyTitle").textContent = q ? "No requests match your search" : filtered ? "Nothing in this list" : "No requests yet";
    $("emptyText").textContent = q ? "Try another name or ID." : filtered ? "Your other requests are still there." : "When someone asks for your help, you will see it here.";
    $("clearFilters").classList.toggle("hidden", !filtered);
    $("emptyState").classList.toggle("hidden", rows.length > 0 || loadState !== "ok");
    $("requestList").classList.toggle("hidden", rows.length === 0);
    renderPager(pages, rows.length);
    document.querySelectorAll("#statusTabs button").forEach(b => {
        b.classList.toggle("active", b.dataset.status === activeFilter);
        b.setAttribute("aria-pressed", String(b.dataset.status === activeFilter));
    });
    renderSpotlight();
    if ($("radarPop").open) renderRadar();
    renderDrawer();
    BloodChat.refreshBadges();
}

/* ---------- The big red card ----------
   Someone is waiting → show the first waiting request (first = the chosen sort: nearest, urgent or newest).
   Nobody is waiting  → tell the donor if new requests can reach them. */
function renderSpotlight() {
    const box = $("spotlight"), waiting = sortedRows(readRequests().filter(r => r.status === "Pending")), r = waiting[0];
    const drop = type => type ? `<span class="rq-drop big">${DROP}<b>${esc(type)}</b></span>` : "";
    box.classList.toggle("calm", !r);
    $("waitingText").textContent = loadState === "loading" ? "Loading your requests…" : loadState === "failed" ? "Your requests could not be loaded."
        : waiting.length ? `${waiting.length === 1 ? "1 person is" : waiting.length + " people are"} waiting for your answer.` : readRequests().length ? "Everything is answered." : "No one has asked for your help yet.";

    if (r) {
        const km = kmOf(r), kind = { nearest: Number.isNaN(km) ? "Waiting for you" : "Nearest request", urgent: "Most urgent request", newest: "Newest request" }[sortMode];
        const facts = [[Number.isNaN(km) ? "" : km + " km", "From you"], [plural(r.units, "unit"), "Needed"], [r.hospital || r.location, r.hospital ? "Hospital" : "Location"]];
        box.innerHTML = `
          <p class="rq-kind"><span class="rq-tag">${esc(priorityOf(r))}</span>${kind} · ${esc(r.sentAt)}</p>
          <h2>${esc(r.recipientName)} needs ${esc(r.bloodType)}</h2>
          <dl>${facts.filter(f => f[0]).map(f => `<div><dd>${esc(f[0])}</dd><dt>${f[1]}</dt></div>`).join("")}</dl>
          <div class="rq-acts"><button type="button" class="rq-btn" data-accept="${esc(r.id)}">Accept request</button><button type="button" class="rq-btn glass" data-decline="${esc(r.id)}">Decline</button><button type="button" class="rq-btn glass" data-details="${esc(r.id)}">Details</button>${nearButton(waiting.length)}</div>
          ${drop(r.bloodType)}`;
        return;
    }
    const name = String(profile.name || "").trim().split(" ")[0], hi = name ? ", " + esc(name[0].toUpperCase() + name.slice(1)) : "";
    let title, text, button = "";
    if (loadState === "loading") { title = "Loading…"; text = "We are getting your requests."; }
    else if (loadState === "failed") { title = "We could not load your requests"; text = "Check your connection, then try again."; button = `<button type="button" class="rq-btn" data-retry>Try again</button>`; }
    else {
        title = (readRequests().length ? "You're all caught up" : "No requests yet") + hi;
        if (availableAgainOn) text = `You donated recently. You can donate again from ${niceDate(availableAgainOn)}.`;
        else if (profile.available === false) { text = "Your availability is off, so new requests won't reach you."; button = `<button type="button" class="rq-btn" data-turn-on>Turn on availability</button>`; }
        else { text = "You are available to donate, so new requests can reach you."; button = `<a class="rq-btn" href="/Donor/Appointments">Book a donation</a>`; }
        button += nearButton(0);
    }
    box.innerHTML = `<h2>${title}</h2><p class="rq-text">${text}</p>${button ? `<div class="rq-acts">${button}</div>` : ""}${drop(profile.bloodType)}`;
}

// Page buttons under the list (hidden when everything fits on one page).
function renderPager(pages, total) {
    const el = $("pager");
    el.classList.toggle("hidden", pages <= 1);
    if (pages <= 1) { el.innerHTML = ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(total, page * PAGE_SIZE);
    el.innerHTML = `<span class="rq-pager-info">Showing ${from}–${to} of ${total}</span><div class="rq-pager-nav">
      <button class="rq-pager-btn" type="button" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
      ${Array.from({ length: pages }, (_, i) => `<button class="rq-pager-btn${i + 1 === page ? " active" : ""}" type="button" data-page="${i + 1}">${i + 1}</button>`).join("")}
      <button class="rq-pager-btn" type="button" data-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="Next page">›</button></div>`;
}

/* ---------- "Requests near me" pop up ----------
   The server sends only the DISTANCE of a request (not a direction). So a drop is as far from the centre
   as the person is from me, and its angle is only chosen to keep the drops away from each other. */
function nearButton(count) {
    return `<button type="button" class="rq-btn glass" data-near><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>Requests near me${count ? `<span class="rq-count">${count}</span>` : ""}</button>`;
}

// km → distance from the centre, in % of the radar. The circles are 5 km (18%), 20 km (31.7%) and 60 km (46.7%).
function radarRadius(km) {
    if (km <= 5) return 14.5 + km / 5 * 3.5;
    if (km <= 20) return 18 + (km - 5) / 15 * 13.7;
    return 31.7 + Math.min((km - 20) / 40, 1) * 12.5;      // more than 60 km stays on the edge
}

// Give every request a place: try 24 angles and take the one that is farthest from the other drops.
function radarPlaces(rows) {
    const places = [];
    rows.forEach(r => {
        let best = null;
        for (let i = 0; i < 24; i++) {
            const deg = (165 + i * 15) % 360;
            if (deg > 250 && deg < 290) continue;          // the "5 km" labels are at the top
            const a = deg * Math.PI / 180, x = 50 + Math.cos(a) * radarRadius(kmOf(r)), y = 50 + Math.sin(a) * radarRadius(kmOf(r));
            const space = Math.min(999, ...places.map(p => Math.hypot(p.x - x, p.y - y)));
            if (!best || space > best.space + 0.01) best = { r, x, y, space };
        }
        places.push(best);
    });
    return places;
}

function renderRadar() {
    const km = r => Number.isNaN(kmOf(r)) ? Infinity : kmOf(r);
    const rows = readRequests().filter(r => r.status === "Pending").sort((a, b) => km(a) - km(b));   // nearest first
    const near = rows.filter(r => km(r) !== Infinity);
    if (!rows.some(r => r.id === radarId)) radarId = rows.length ? rows[0].id : null;

    $("radarArea").innerHTML = `
      <i class="rd-ring" style="width:93.4%"></i><i class="rd-ring" style="width:63.4%"></i><i class="rd-ring" style="width:36%"></i><i class="rd-sweep"></i>
      <span class="rd-km" style="top:3.3%">60 km</span><span class="rd-km" style="top:18.3%">20 km</span><span class="rd-km" style="top:32%">5 km</span>
      <b class="rd-you">You</b>
      ${radarPlaces(near).map(({ r, x, y }) => `
        <button type="button" class="rd-pin ${priorityOf(r).toLowerCase()}${r.id === radarId ? " on" : ""}${y > 78 ? " up" : ""}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%" data-pick="${esc(r.id)}" aria-label="${esc(r.recipientName)}, ${esc(r.bloodType)}, ${kmOf(r)} km">
          ${DROP}<b>${esc(r.bloodType)}</b><span>${esc(String(r.recipientName).split(" ")[0])}, ${kmOf(r)} km</span></button>`).join("")}`;
    $("radarArea").classList.toggle("many", near.length > 6);   // many drops: only the chosen one shows its name

    $("radarTitle").textContent = !rows.length ? "No one is waiting right now" : rows.length === 1 ? "1 person is waiting" : `${rows.length} people are waiting`;
    $("radarText").textContent = near.length ? `The nearest one is ${kmOf(near[0])} km away.`
        : rows.length ? "Their distance from you is not known."
        : availableAgainOn ? `You donated recently. You can donate again from ${niceDate(availableAgainOn)}.`
        : profile.available === false ? "Your availability is off, so new requests won't reach you."
        : "When someone asks for your help, a drop appears here at their distance from you.";
    $("radarList").innerHTML = rows.map(r => {
        const on = r.id === radarId, id = esc(r.id);
        return `<div class="rd-row${on ? " on" : ""}">
          <button type="button" class="rd-name" data-pick="${id}" aria-expanded="${on}">
            <span><strong>${esc(r.recipientName)}</strong><span class="rq-tag ${priorityOf(r).toLowerCase()}">${esc(priorityOf(r))}</span></span>
            <em>${km(r) === Infinity ? "<small>Distance unknown</small>" : `${kmOf(r)} <small>km</small>`}</em>
            <small>${esc([r.bloodType, r.hospital || r.location, plural(r.units, "unit")].filter(Boolean).join(", "))}</small></button>
          ${on ? `<div class="rd-acts"><button type="button" class="rq-btn main" data-accept="${id}">Accept</button><button type="button" class="rq-btn" data-decline="${id}">Decline</button><button type="button" class="rq-btn" data-details="${id}">Details</button></div>` : ""}</div>`;
    }).join("");
    $("radarNote").textContent = near.length ? "Press a drop or a name to answer. The drops show the distance, not the direction." : "";
}
function openRadar() { radarId = null; renderRadar(); $("radarPop").showModal(); $("radarTitle").focus(); }

/* ---------- Rest period (in the summary card) ---------- */
const REST_DAYS = 90;                    // a donor rests about 3 months after a donation
function renderReady() {
    const left = availableAgainOn ? Math.max(0, Math.ceil((new Date(availableAgainOn + "T12:00:00") - new Date()) / 86400000)) : 0;
    const [title, text] = availableAgainOn ? [`${plural(left, "day")} of rest left`, `Available again on ${niceDate(availableAgainOn)}.`]
        : profile.available === false ? ["Paused", "New requests won't reach you."] : ["Ready to donate", "New requests will reach you."];
    const done = Math.max(4, Math.min(100, (REST_DAYS - left) / REST_DAYS * 100));
    $("readyBox").className = "rq-ready " + (availableAgainOn ? "rest" : profile.available === false ? "paused" : "");   // green = ready, white = resting, dark = paused
    $("readyBox").innerHTML = `<b>${title}</b><p>${esc(text)}</p>${availableAgainOn ? `<div class="rq-rest"><i style="width:${done}%"></i></div>` : ""}`;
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

function toast(message) { ($("radarPop").open ? $("radarPop") : document.body).append($("toast"));   // an open pop up covers the page, so the message moves into it
    $("toast").textContent = message; $("toast").classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2800); }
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
    if (saving) return;
    saving = true;
    try { await Api.put(`/api/requests/${encodeURIComponent(id)}/status`, { status }); await loadRequests(); }
    catch (err) { toast(err.message); return; }
    finally { saving = false; }
    // Completing a donation starts the 3-month rest → read my availability again.
    if (status === "Completed") loadProfile();
    toast(status === "Accepted" ? "Request accepted. Coordinate through the hospital." : status === "Declined" ? "Request declined." : "Donation marked as completed.");
}

// Changing the filter / search / sort starts again from page 1.
function resetAndRender() { page = 1; renderRequests(); }
$("sortSelect").addEventListener("change", () => { sortMode = $("sortSelect").value; resetAndRender(); });
$("statusTabs").addEventListener("click", e => {
    const tab = e.target.closest("[data-status]"); if (!tab) return;
    activeFilter = tab.dataset.status; resetAndRender();
});
$("searchInput").addEventListener("input", resetAndRender);
$("clearFilters").addEventListener("click", () => { $("searchInput").value = ""; activeFilter = "All"; resetAndRender(); });
$("pager").addEventListener("click", e => {
    const btn = e.target.closest("[data-page]"); if (!btn || btn.disabled) return;
    page = Number(btn.dataset.page); renderRequests();
    $("requestList").scrollIntoView({ behavior: "smooth", block: "nearest" });
});

// Click a row (or its button) → open the details panel, where the donor accepts or declines.
$("requestList").addEventListener("click", e => { const row = e.target.closest("[data-select]"); if (row) openDrawer(row.dataset.select); });

// Buttons of the big red card.
$("spotlight").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.accept) updateStatus(b.dataset.accept, "Accepted");
    if (b.dataset.decline) updateStatus(b.dataset.decline, "Declined");
    if (b.dataset.details) openDrawer(b.dataset.details);
    if ("near" in b.dataset) openRadar();
    if ("turnOn" in b.dataset) $("availabilityToggle").click();
    if ("retry" in b.dataset) { loadState = "loading"; renderSpotlight(); loadRequests(); }
});

// "Requests near me" pop up: choose a request, answer it, or close.
$("radarPop").addEventListener("click", async e => {
    if (e.target === $("radarPop") || e.target.closest("#radarClose")) return $("radarPop").close();   // dark background or ×
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.pick) {
        radarId = b.dataset.pick; renderRadar();
        const row = document.querySelector(".rd-row.on .rd-name");
        row.focus({ preventScroll: true }); row.parentElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    if (b.dataset.details) { $("radarPop").close(); openDrawer(b.dataset.details); }
    if (b.dataset.accept || b.dataset.decline) {
        await updateStatus(b.dataset.accept || b.dataset.decline, b.dataset.accept ? "Accepted" : "Declined");
        if (!$("radarPop").contains(document.activeElement) || document.activeElement === $("radarPop")) $("radarTitle").focus();
    }
});
$("radarPop").addEventListener("close", () => document.body.append($("toast")));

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
    if (e.key === "Escape" && selectedRequestId) closeDrawer();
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
// Read my profile (availability, name, blood type) and refresh the switch, the red card and the summary.
function applyProfile(p) {
    profile = p || {};
    availableAgainOn = profile.availableAgainOn || "";
    $("availabilityToggle").checked = !!profile.available;
    renderAvailability(); renderReady(); renderSpotlight();
}
function loadProfile() { return Api.get("/api/profile").then(applyProfile).catch(() => { }); }
$("availabilityToggle").addEventListener("change", async () => {
    const available = $("availabilityToggle").checked;
    renderAvailability();
    try {
        await Api.put("/api/profile/availability", { available });
        profile.available = available; renderReady(); renderSpotlight();
        toast(available ? "Your status is now available." : "Your status is now unavailable.");
    } catch (err) {
        $("availabilityToggle").checked = !available; renderAvailability(); toast(err.message);
    }
});

// Start: read my profile and my requests from the server.
loadProfile();
renderAvailability();
renderReady();
renderRequests();
loadRequests();

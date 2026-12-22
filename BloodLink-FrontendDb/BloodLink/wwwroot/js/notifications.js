/* =====================================================================
   BloodLink — notifications dropdown (click the bell → the list drops down)

   Used by:
     - Donor and "Needs blood" (Recipient) pages: nav.js loads this file by itself,
       and we add the bell next to the profile menu.
     - Hospital dashboard: hospital.js calls
         Notifications.attach(bellButton, () => [ ...items ]);

   One notification (item) looks like this:
     {
       id:    "req-12",            // unique, used to remember what was already seen
       icon:  "🩸",
       tone:  "red",               // red | amber | green | blue (the icon colour)
       title: "New blood request",
       text:  "Ahmad needs O+ · Urgent",
       time:  "2026-12-05T10:00:00Z",   // optional
       href:  "/Donor/Requests",   // where to go when clicked   (or)
       onClick: () => { ... }      // what to do when clicked
     }
   ===================================================================== */
(function () {
  // Load the CSS once.
  if (!document.querySelector('link[href="/css/notifications.css"]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/css/notifications.css";
    document.head.appendChild(css);
  }

  const SEEN_KEY = "bloodlinkSeenNotifications";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Remember which notifications were already seen (in this browser) ----------
  function getSeen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { return []; } }
  function markSeen(ids) {
    const all = [...new Set([...getSeen(), ...ids])].slice(-300);   // keep the list small
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(all)); } catch { }
  }

  // Small line icons, so the list looks the same on every device (an unknown icon falls back to the emoji itself).
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    "🩸": svg('<path d="M12 3s-6 6.6-6 10.8a6 6 0 0012 0C18 9.6 12 3 12 3z"/>'),
    "💬": svg('<path d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-8l-5 4v-4H5a2 2 0 01-2-2V7a2 2 0 012-2z"/><path d="M8 10h8M8 13h5"/>'),
    "✓": svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.6 2.6L16 9.6"/>'),
    "✕": svg('<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'),
    "📅": svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>'),
    "🏛": svg('<path d="M3 10l9-6 9 6M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 20h18"/>'),
    "💳": svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10h18M7 15h3"/>'),
    "📥": svg('<path d="M4 13l2-7h12l2 7v5a1 1 0 01-1 1H5a1 1 0 01-1-1z"/><path d="M4 13h4l1.5 2h5L16 13h4"/>')
  };
  const iconHtml = (n) => ICONS[n.icon] || esc(n.icon || "🔔");

  // "2026-12-05T10:00:00Z" → "3h ago"
  function timeAgo(value) {
    if (!value) return "";
    const minutes = Math.round((Date.now() - new Date(value)) / 60000);
    if (isNaN(minutes)) return "";
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes + "m ago";
    if (minutes < 60 * 24) return Math.round(minutes / 60) + "h ago";
    return Math.round(minutes / 60 / 24) + "d ago";
  }

  // ---------- Build the dropdown for one bell button ----------
  // getItems() returns the list (or a Promise of the list). It is called every time the bell is clicked.
  function attach(button, getItems) {
    // The dropdown box is placed right after the button, inside a wrapper.
    const wrap = document.createElement("div");
    wrap.className = "bl-notif";
    button.parentNode.insertBefore(wrap, button);
    wrap.appendChild(button);

    const menu = document.createElement("div");
    menu.className = "bl-notif-menu";
    menu.hidden = true;
    menu.innerHTML = `<div class="bl-notif-head"><div><b>Notifications</b><small>Stay up to date</small></div><span class="bl-notif-count" hidden></span><button type="button" class="bl-notif-markall" hidden>Mark all as read</button></div><div class="bl-notif-list"></div>`;
    wrap.appendChild(menu);

    button.setAttribute("aria-expanded", "false");
    let items = [];

    // Draws the list inside the dropdown: "New" first, then "Earlier".
    function draw() {
      const seen = getSeen();
      const isNew = (n) => !seen.includes(n.id);
      const newCount = items.filter(isNew).length;
      const count = menu.querySelector(".bl-notif-count");
      count.hidden = newCount === 0;
      count.textContent = newCount + " new";
      menu.querySelector(".bl-notif-markall").hidden = newCount === 0;

      const row = (n, i) => `
        <button type="button" class="bl-notif-item${isNew(n) ? " is-new" : ""}" data-index="${i}">
          <span class="bl-notif-icon ${esc(n.tone || "red")}">${iconHtml(n)}</span>
          <span class="bl-notif-text"><b>${esc(n.title)}</b><small>${esc(n.text || "")}</small></span>
          <span class="bl-notif-time">${esc(timeAgo(n.time))}<i></i></span>
        </button>`;
      const group = (label, list) => list.length ? `<div class="bl-notif-group">${label}</div>${list.map(({ n, i }) => row(n, i)).join("")}` : "";
      const indexed = items.map((n, i) => ({ n, i }));

      menu.querySelector(".bl-notif-list").innerHTML = items.length
        ? group("New", indexed.filter(({ n }) => isNew(n))) + group("Earlier", indexed.filter(({ n }) => !isNew(n)))
        : `<div class="bl-notif-empty"><span>${svg('<path d="M6 9a6 6 0 0112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2.2 2.2 0 004 0"/><path d="M9.5 10.5l1.7 1.7 3.3-3.4"/>')}</span><b>You're all caught up</b><small>New requests and updates will show up here.</small></div>`;
    }

    // Red dot on the bell = there is something not seen yet.
    function updateDot() {
      const seen = getSeen();
      const unseen = items.filter((n) => !seen.includes(n.id)).length;
      button.classList.toggle("has-new", unseen > 0);
      button.dataset.count = unseen > 9 ? "9+" : String(unseen);
    }

    async function refresh() {
      try { items = (await getItems()) || []; } catch { items = []; }
      updateDot();
      if (!menu.hidden) draw();
    }

    async function open() {
      await refresh();
      draw();
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
      // The "New" group stays visible while the list is open. Closing it (or "Mark all as read") makes everything seen.
      updateDot();
    }
    function close() {
      if (menu.hidden) return;
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
      markSeen(items.map((n) => n.id));   // you looked at the list → everything is seen now
      updateDot();
    }

    // Click the bell → open / close.
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();   // so the "click outside" code below does not close it again
      menu.hidden ? open() : close();
    });

    // "Mark all as read" → everything is seen, the badge goes away.
    menu.querySelector(".bl-notif-markall").addEventListener("click", (e) => {
      e.stopPropagation();
      markSeen(items.map((n) => n.id));
      updateDot();
      draw();
    });

    // Click one notification → go to it.
    menu.addEventListener("click", (e) => {
      const el = e.target.closest(".bl-notif-item");
      if (!el) return;
      const n = items[Number(el.dataset.index)];
      close();
      if (n.onClick) n.onClick();
      else if (n.href) window.location.href = n.href;
    });

    // Click anywhere else, or press Esc → close.
    document.addEventListener("click", (e) => { if (!menu.hidden && !wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

    refresh();                          // show the red dot when the page opens
    setInterval(refresh, 60 * 1000);    // and check again every minute
    return { refresh };
  }

  window.Notifications = { attach };

  // =====================================================================
  //   Donor and Recipient: add the bell to the top bar and fill it.
  // =====================================================================
  let user = null;
  try { user = JSON.parse(localStorage.getItem("bloodlinkUser") || "null"); } catch { }
  const token = localStorage.getItem("bloodlinkToken");
  if (!user || !token || (user.role !== "Donor" && user.role !== "Recipient")) return;

  // Small GET helper (api.js may not be loaded yet when this file runs).
  async function get(url) {
    const res = await fetch(url, { headers: { Accept: "application/json", Authorization: "Bearer " + token } });
    if (!res.ok) return null;
    return res.json();
  }

  // Unread chat messages: { "12": 3 } → one notification per request.
  async function chatItems(page) {
    const unread = (await get("/api/chat/unread")) || {};
    return Object.keys(unread).map((requestId) => ({
      id: `chat-${requestId}-${unread[requestId]}`,
      icon: "💬", tone: "blue",
      title: `${unread[requestId]} new message${unread[requestId] === 1 ? "" : "s"}`,
      text: `In the chat of request #${requestId}`,
      href: page
    }));
  }

  // ---------- Donor ----------
  async function donorItems() {
    const [requests, appointments, chats] = await Promise.all([
      get("/api/requests/received"), get("/api/appointments/mine"), chatItems("/Donor/Requests")
    ]);
    const list = [];

    // Requests that wait for my answer.
    (requests || []).filter((r) => r.status === "Pending").forEach((r) => list.push({
      id: `req-${r.id}`,
      icon: "🩸", tone: "red",
      title: r.priority === "Urgent" ? "Urgent blood request" : "New blood request",
      text: `${r.recipientName} needs ${r.bloodType}${r.hospital ? " at " + r.hospital : ""}`,
      time: r.dateValue,
      href: "/Donor/Requests"
    }));

    // The hospital answered my appointment.
    (appointments || []).filter((a) => a.status === "Approved" || a.status === "Declined").slice(0, 10).forEach((a) => list.push({
      id: `appt-${a.id}-${a.status}`,
      icon: a.status === "Approved" ? "✓" : "✕",
      tone: a.status === "Approved" ? "green" : "amber",
      title: a.status === "Approved" ? "Appointment approved" : "Appointment declined",
      text: a.status === "Approved"
        ? `${a.facilityName} · ${a.confirmedDate || a.requestedDate} ${a.confirmedTime || a.requestedTime}`
        : `${a.facilityName}${a.declineReason ? " · " + a.declineReason : ""}`,
      time: a.updatedAt,
      href: `/Donor/MyAppointments?id=${a.id}`   // opens this appointment directly
    }));

    return [...chats, ...list].sort((a, b) => new Date(b.time || Date.now()) - new Date(a.time || Date.now()));
  }

  // ---------- Recipient (needs blood) ----------
  async function recipientItems() {
    const [requests, chats] = await Promise.all([get("/api/requests/sent"), chatItems("/Recipient/Requests")]);
    const list = [];

    // A donor answered my request.
    (requests || []).filter((r) => r.status === "Accepted" || r.status === "Declined" || r.status === "Completed").slice(0, 10).forEach((r) => list.push({
      id: `sent-${r.id}-${r.status}`,
      icon: r.status === "Declined" ? "✕" : "✓",
      tone: r.status === "Declined" ? "amber" : "green",
      title: r.status === "Accepted" ? `${r.donorName} accepted your request`
           : r.status === "Completed" ? `Donation completed by ${r.donorName}`
           : `${r.donorName} declined your request`,
      text: r.status === "Accepted" ? `${r.bloodType} · you can now contact the donor` : `${r.bloodType} · request #${r.id}`,
      time: r.dateValue,
      href: "/Recipient/Requests"
    }));

    return [...chats, ...list].sort((a, b) => new Date(b.time || Date.now()) - new Date(a.time || Date.now()));
  }

  // Put the bell next to the profile menu (pages with #profileMenu).
  function addBell() {
    const profile = document.getElementById("profileMenu");
    if (!profile) return;
    const bell = document.createElement("button");
    bell.type = "button";
    bell.className = "bl-notif-bell";
    bell.setAttribute("aria-label", "Notifications");
    bell.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2.2 2.2 0 004 0"/></svg>`;
    profile.parentNode.insertBefore(bell, profile);
    attach(bell, user.role === "Donor" ? donorItems : recipientItems);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addBell);
  else addBell();
})();

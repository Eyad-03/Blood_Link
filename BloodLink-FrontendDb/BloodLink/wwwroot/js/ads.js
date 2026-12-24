/* =====================================================================
   BloodLink — public health events page (Views/Home/Ads.cshtml)
   1. The turning cards at the top    2. The list with search and filters
   3. The details window
   The events come from ads-data.js (window.BloodLinkAds).
   ===================================================================== */
(function () {
  const A = window.BloodLinkAds, $ = id => document.getElementById(id), esc = A.esc;
  const MAX_CARDS = 8;          // how many events the turning cards show
  const TURN_EVERY_MS = 6000;   // the cards turn alone until the visitor uses them
  let all = [];                 // the live events
  let cards = [], current = 0;  // events of the turning cards, and the one in the middle

  // Colours and drawing of every event type (the names are "icon" in CATEGORIES, ads-data.js)
  const LOOKS = {
    stethoscope: { c: "#13805a", c2: "#0b5a45", d: "M6 3H4v6a5 5 0 0 0 10 0V3h-2M9 14v2a5 5 0 0 0 10 0v-2M19 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" },
    pulse:       { c: "#2f63b8", c2: "#1d3f86", d: "M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20zM4.5 12H9l1.5-3 2.5 5 1.3-2h5" },
    drop:        { c: "#c81f3d", c2: "#7d0f28", d: "M12 3s-6.5 6.8-6.5 11.3a6.5 6.5 0 0 0 13 0C18.5 9.8 12 3 12 3zM9 14.5a3 3 0 0 0 3 3" },
    tag:         { c: "#b8560b", c2: "#833806", d: "M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8zM7.5 8.8a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z" },
    megaphone:   { c: "#6b41b0", c2: "#45297a", d: "M3 10v4a1 1 0 0 0 1 1h3l7 4V5L7 9H4a1 1 0 0 0-1 1zM17.5 8.5a5 5 0 0 1 0 7" },
    spark:       { c: "#0d6f7e", c2: "#0a4651", d: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" }
  };
  const look = a => LOOKS[A.CATEGORIES[a.category]?.icon] || LOOKS.drop;
  const colours = a => `style="--c:${look(a).c};--c2:${look(a).c2}"`;
  const drawing = (a, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${look(a).d}"/></svg>`;
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  const planRank = { premium: 0, featured: 1, basic: 2 };
  const byPlan = (x, y) => (planRank[x.plan] ?? 2) - (planRank[y.plan] ?? 2);
  const bySoonest = (x, y) => x.eventDate.localeCompare(y.eventDate) || x.startTime.localeCompare(y.startTime);
  const planTag = a => a.plan === "premium" ? "Premium" : a.plan === "featured" ? "Featured" : "";
  const times = a => `${esc(A.formatTime(a.startTime))} – ${esc(A.formatTime(a.endTime))}`;
  const datePart = (a, options) => esc(A.formatDate(a.eventDate, options));

  /* ---------- 1. The turning cards ---------- */
  const stage = $("cfStage");

  function cardHTML(a, i) {
    return `<article class="cf-card" ${colours(a)} data-index="${i}">
      ${drawing(a, "cf-drawing")}
      <div class="cf-top">
        <div class="cf-date"><b>${datePart(a, { day: "numeric" })}</b><span>${datePart(a, { month: "short" })}<br>${datePart(a, { weekday: "short" })}</span></div>
        <div class="cf-tags">${planTag(a) ? `<span>★ ${planTag(a)}</span>` : ""}${a.badge ? `<em>${esc(a.badge)}</em>` : ""}</div>
      </div>
      <div>
        <h3>${esc(a.title)}</h3>
        <p>${esc(a.hospital)}, ${esc(a.department)}</p>
        <div class="cf-more"><div>
          <div class="cf-facts"><span>${A.ICONS.clock}${times(a)}</span><span>${A.ICONS.pin}<i>${esc(a.location)}</i></span></div>
          <button type="button" class="cf-open" data-ad="${esc(a.id)}">View details ${ARROW}</button>
        </div></div>
      </div>
    </article>`;
  }

  function renderCards() {
    // Paid plans (premium, then featured) come first, then the soonest events
    cards = [...all].sort((x, y) => byPlan(x, y) || bySoonest(x, y)).slice(0, MAX_CARDS);
    current = 0;
    $("carousel").hidden = cards.length === 0;
    $("cfControls").hidden = cards.length < 2;
    stage.innerHTML = cards.map(cardHTML).join("");
    $("cfDots").innerHTML = cards.map((a, i) => `<button type="button" data-dot="${i}" aria-label="Show ${esc(a.title)}"></button>`).join("");
    placeCards();
  }

  // Gives every card its place: 0 = middle, -1 and 1 = beside it, -2 and 2 = far, anything else = hidden.
  // The CSS (.cf-card[data-place]) does the 3D position and the movement.
  function placeCards() {
    const n = cards.length;
    [...stage.children].forEach((card, i) => {
      let place = (i - current + n) % n;
      if (place > n / 2) place -= n;          // the shorter way around the circle
      card.dataset.place = Math.abs(place) > 2 ? "hidden" : place;
      card.setAttribute("aria-hidden", String(place !== 0));
    });
    [...$("cfDots").children].forEach((dot, i) => {
      if (i === current) dot.setAttribute("aria-current", "true"); else dot.removeAttribute("aria-current");
    });
    if (n) $("cfDots").style.setProperty("--c", look(cards[current]).c);
  }
  function turnTo(i) {
    if (!cards.length) return;
    current = (i + cards.length) % cards.length;
    placeCards();
  }

  // The cards turn alone. They wait while the mouse or the keyboard is on them, and stop after the visitor turns them.
  let autoTurn = matchMedia("(prefers-reduced-motion: reduce)").matches ? null : setInterval(() => {
    if (document.hidden || $("adDialog").open || $("carousel").matches(":hover, :focus-within")) return;
    turnTo(current + 1);
  }, TURN_EVERY_MS);
  function userTurn(i) { clearInterval(autoTurn); autoTurn = null; turnTo(i); }

  const side = document.documentElement.dir === "rtl" ? -1 : 1;   // in Arabic the next card is on the left
  $("cfPrev").addEventListener("click", () => userTurn(current - 1));
  $("cfNext").addEventListener("click", () => userTurn(current + 1));
  $("cfDots").addEventListener("click", e => { const dot = e.target.closest("[data-dot]"); if (dot) userTurn(Number(dot.dataset.dot)); });
  $("carousel").addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") userTurn(current - side);
    if (e.key === "ArrowRight") userTurn(current + side);
  });

  // Drag or swipe
  let startX = null, dragged = false;
  stage.addEventListener("pointerdown", e => { startX = e.clientX; dragged = false; });
  window.addEventListener("pointerup", e => {
    if (startX === null) return;
    const moved = e.clientX - startX;
    startX = null;
    if (Math.abs(moved) < 50) return;
    dragged = true;                           // so the click after the drag does not open an event
    userTurn(current + (moved < 0 ? side : -side));
  });
  window.addEventListener("pointercancel", () => { startX = null; });
  // A click on a side card brings it to the middle; a click on the middle card opens the details
  stage.addEventListener("click", e => {
    if (dragged) { dragged = false; return; }
    const card = e.target.closest(".cf-card");
    if (!card) return;
    const i = Number(card.dataset.index);
    if (i === current) openAd(cards[i].id); else userTurn(i);
  });

  /* ---------- 2. The list ---------- */
  function filtered() {
    const q = $("adSearch").value.trim().toLowerCase(), dept = $("deptFilter").value, type = $("typeFilter").value;
    const by = {
      soon: bySoonest,
      new: (x, y) => String(y.createdAt || y.startDate).localeCompare(String(x.createdAt || x.startDate)),
      popular: (x, y) => (y.views || 0) - (x.views || 0)
    }[$("sortBy").value];
    return all
      .filter(a => (dept === "all" || a.department === dept) && (type === "all" || a.category === type) &&
        (!q || [a.title, a.department, a.category, a.hospital, a.description, a.badge, a.location].some(v => `${v || ""} ${tr(v || "")}`.toLowerCase().includes(q))))
      .sort((x, y) => byPlan(x, y) || by(x, y));   // paid plans first, then the chosen order
  }

  function rowHTML(a) {
    return `<button type="button" class="ev-row" ${colours(a)} data-ad="${esc(a.id)}">
      <span class="ev-icon">${drawing(a)}</span>
      <span class="ev-title"><b>${esc(a.title)}</b><small>${esc(a.hospital)}${planTag(a) ? `<i>★ ${planTag(a)}</i>` : ""}</small></span>
      <span class="ev-when">${datePart(a, { weekday: "short", day: "numeric", month: "short" })}<small>${times(a)}</small></span>
      <span class="ev-where">${esc(a.department)}<small>${esc(a.location)}</small></span>
      <span class="ev-badge">${esc(a.badge)}</span>
      <span class="ev-go">${ARROW}</span>
    </button>`;
  }

  function renderList() {
    const list = filtered();
    $("adList").innerHTML = list.map(rowHTML).join("");
    $("resultsLine").textContent = list.length === all.length && all.length > 1
      ? `All ${all.length} events`
      : `${list.length} event${list.length === 1 ? "" : "s"}`;
    $("emptyState").hidden = list.length > 0;
    $("clearFilters").hidden = all.length === 0;
    $("emptyTitle").textContent = all.length ? "No events match your search" : "No events right now";
    $("emptyText").textContent = all.length ? "Try another department or clear the filters." : "New events from hospitals will appear here.";
  }

  // Fills a filter menu and keeps the chosen value if it is still there
  function fillSelect(id, first, values) {
    const select = $(id), chosen = select.value;
    select.innerHTML = `<option value="all">${first}</option>` + values.map(v => `<option>${esc(v)}</option>`).join("");
    select.value = values.includes(chosen) ? chosen : "all";
  }

  function refresh() {
    all = A.load().filter(a => A.status(a) === "Active" && a.eventDate >= A.today());
    fillSelect("deptFilter", "All departments", [...new Set(all.map(a => a.department))].sort());
    fillSelect("typeFilter", "All types", Object.keys(A.CATEGORIES).filter(c => all.some(a => a.category === c)));
    renderCards();
    renderList();
  }

  $("adSearch").addEventListener("input", renderList);
  ["deptFilter", "typeFilter", "sortBy"].forEach(id => $(id).addEventListener("change", renderList));
  $("clearFilters").addEventListener("click", () => {
    $("adSearch").value = ""; $("deptFilter").value = $("typeFilter").value = "all";
    renderList();
  });
  $("adList").addEventListener("click", e => { const row = e.target.closest("[data-ad]"); if (row) openAd(row.dataset.ad); });

  /* ---------- 3. The details window ---------- */
  const dlg = $("adDialog");
  let toastTimer = null;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  // Count one view per ad per browser session — POST /api/ads/{id}/view
  function bumpViews(id) {
    const k = "bloodlinkAdSeen"; let seen = [];
    try { seen = JSON.parse(sessionStorage.getItem(k) || "[]"); } catch { }
    if (seen.includes(id)) return;
    fetch(`/api/ads/${encodeURIComponent(id)}/view`, { method: "POST" }).catch(() => { });
    try { sessionStorage.setItem(k, JSON.stringify([...seen, id])); } catch { }
  }

  function openAd(id) {
    const a = all.find(x => String(x.id) === String(id));
    if (!a) { toast("This event is no longer available."); return; }
    const days = Math.round((new Date(a.eventDate + "T12:00:00") - new Date(A.today() + "T12:00:00")) / 864e5);
    const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
    $("dlgBody").innerHTML = `
      <header class="dlg-hero" ${colours(a)}>
        ${drawing(a, "cf-drawing")}
        <button class="dlg-close" type="button" data-close aria-label="Close">×</button>
        <div class="dlg-tags">${a.badge ? `<em>${esc(a.badge)}</em>` : ""}<span>${esc(a.category)}</span>${planTag(a) ? `<span>★ ${planTag(a)}</span>` : ""}</div>
        <h2 id="dlgTitle">${esc(a.title)}</h2>
        <p>${esc(a.hospital)}, ${esc(a.department)}</p>
      </header>
      <div class="dlg-content" ${colours(a)}>
        <p class="dlg-desc">${esc(a.description)}</p>
        <ul class="dlg-facts">
          <li>${A.ICONS.clock}<div><b>${datePart(a, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</b><small>${when}, ${times(a)}</small></div></li>
          <li>${A.ICONS.pin}<div><b>${esc(a.location)}</b><small>${esc(a.hospital)}</small></div></li>
          <li>${A.ICONS.phone}<div><b>${esc(a.phone)}</b><small>${a.booking ? "Booking by phone is required, places may be limited" : "Contact number"}</small></div></li>
        </ul>
        <p class="dlg-legal">Sponsored listing by ${esc(a.hospital)}. Please confirm the details with the hospital before visiting.</p>
      </div>`;
    bumpViews(a.id);
    if (location.hash !== `#${a.id}`) history.replaceState(null, "", `#${encodeURIComponent(a.id)}`);
    if (!dlg.open) dlg.showModal();
  }
  dlg.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));
  dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });

  /* ---------- Start ---------- */
  const openFromLink = () => { const id = decodeURIComponent(location.hash.slice(1)); if (id) openAd(id); };
  window.addEventListener("bloodlink:ads", refresh);   // the ads arrived from the server
  window.addEventListener("hashchange", openFromLink);
  A.fetchPublic().then(openFromLink);                  // e.g. /Home/Ads#5 opens event 5
})();

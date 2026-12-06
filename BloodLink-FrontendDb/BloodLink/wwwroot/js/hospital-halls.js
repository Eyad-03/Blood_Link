/* =====================================================================
   Hospital dashboard — "Book a hall" section (#hall-browse)
   The hospital chooses a venue and sends a booking request.

     GET  /api/halls             the venues
     POST /api/halls/bookings    the booking form + 3 documents (multipart/form-data)

   After sending, the request appears in "Hall bookings" (hall-bookings.js),
   where the hospital pays once the conference supervisor approves it.
   ===================================================================== */
(function () {
  const byId = id => document.getElementById(id);
  if (!byId("hall-browse")) return;

  let halls = [];
  let bookingHall = null;   // the venue in the booking form

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const notify = msg => (typeof toast === "function" ? toast(msg) : alert(msg));
  const open = d => (typeof d.showModal === "function" ? d.showModal() : d.setAttribute("open", ""));
  const close = d => (d.open && typeof d.close === "function" ? d.close() : d.removeAttribute("open"));
  const rating = h => h.rating > 0 ? `★ ${h.rating}` : "New";

  /* ---------- Load the venues ---------- */
  async function loadHalls() {
    try { halls = await Api.get("/api/halls"); } catch (err) { notify(err.message); }
    render();
  }

  /* ---------- Venue cards ---------- */
  function render() {
    const q = byId("hbvSearch").value.trim().toLowerCase();
    const gov = byId("hbvGovernorate").value, event = byId("hbvEvent").value;
    const capacity = Number(byId("hbvCapacity").value || 0), sort = byId("hbvSort").value;

    const rows = halls.filter(h =>
      (!q || [h.name, h.location, h.governorate, h.entity].some(v => String(v || "").toLowerCase().includes(q))) &&
      (!gov || h.governorate === gov) && (!event || h.events.includes(event)) && (!capacity || h.capacity >= capacity));
    if (sort === "priceLow") rows.sort((a, b) => a.price - b.price);
    if (sort === "capacity") rows.sort((a, b) => b.capacity - a.capacity);

    byId("hbvCount").textContent = rows.length;
    byId("hbvReset").hidden = !(q || gov || event || capacity);
    byId("hbvGrid").innerHTML = rows.length ? rows.map(h => `
      <article class="hbv-card">
        <div class="hbv-media"><img src="${esc(h.image)}" alt="${esc(h.name)}" loading="lazy">${h.tag ? `<span class="hbv-tag">${esc(h.tag)}</span>` : ""}<span class="hbv-rating">${rating(h)}</span></div>
        <div class="hbv-body">
          <h3>${esc(h.name)}</h3>
          <p class="hbv-loc">${esc(h.location)} · ${esc(h.governorate)}</p>
          <div class="hbv-meta"><span>♙ ${h.capacity} people</span><span>▣ ${h.events.map(esc).join(", ")}</span></div>
          <div class="hbv-foot">
            <div class="hbv-price"><b>${h.price}</b> JOD<small>per event / day</small></div>
            <button class="secondary-button" type="button" data-hbv-details="${h.id}">Details</button>
            <button class="primary-button" type="button" data-hbv-book="${h.id}">Book</button>
          </div>
        </div>
      </article>`).join("")
      : `<div class="hbv-empty"><b>No venues match these filters</b><small>Try another governorate or clear the filters.</small></div>`;
  }

  /* ---------- Venue details ---------- */
  function showDetails(id) {
    const h = halls.find(x => x.id === Number(id)); if (!h) return;
    byId("hbvDetailsBody").innerHTML = `
      <div class="hbv-d-hero"><img src="${esc(h.image)}" alt="${esc(h.name)}">
        <button class="checkout-close" type="button" data-hbv-close aria-label="Close">×</button>
        <div class="hbv-d-title"><span class="section-kicker">${esc(h.entity)} · ${esc(h.governorate)}</span><h2 id="hbvDetailsTitle">${esc(h.name)}</h2><small>${esc(h.location)}</small></div></div>
      <div class="checkout-inner">
        <p class="hbv-d-desc">${esc(h.description)}</p>
        <div class="hbv-d-facts">
          <div><small>Capacity</small><b>${h.capacity} people</b></div>
          <div><small>Rating</small><b>${h.rating > 0 ? h.rating + " / 5" : "New venue"}</b></div>
          <div><small>Price</small><b>${h.price} JOD</b></div>
        </div>
        <div><small class="hbv-d-label">SUITABLE FOR</small><div class="hbv-chips">${h.events.map(e => `<span>${esc(e)}</span>`).join("")}</div></div>
        <div><small class="hbv-d-label">FACILITIES</small><div class="hbv-chips green">${h.features.map(f => `<span>✓ ${esc(f)}</span>`).join("") || "<span>Basic equipment</span>"}</div></div>
        <div class="hb-dialog-actions"><button class="secondary-button" type="button" data-hbv-close>Close</button><button class="primary-button" type="button" data-hbv-book="${h.id}">Book this hall <span>→</span></button></div>
      </div>`;
    open(byId("hbvDetailsDialog"));
  }

  /* ---------- Booking form ---------- */
  function startBooking(id) {
    const h = halls.find(x => x.id === Number(id)); if (!h) return;
    bookingHall = h;
    close(byId("hbvDetailsDialog"));
    const form = byId("hbvBookForm");
    byId("hbvBookHall").textContent = `${h.name} · ${h.governorate} · ${h.price} JOD`;
    byId("hbvBookError").hidden = true;

    // Fill what we already know about the hospital (it can be changed)
    const user = Api.getUser() || {};
    const hospital = document.querySelector(".hospital-switch b")?.textContent.trim();
    if (!form.elements.organization.value) form.elements.organization.value = hospital || "";
    if (!form.elements.contactName.value) form.elements.contactName.value = user.name || "";
    if (!form.elements.email.value) form.elements.email.value = user.email || "";
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    form.elements.eventDate.min = tomorrow.toISOString().slice(0, 10);
    form.elements.attendees.max = h.capacity;
    open(byId("hbvBookDialog"));
  }

  byId("hbvBookForm").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.currentTarget, error = byId("hbvBookError");
    const fail = msg => { error.hidden = false; error.textContent = msg; };
    if (!form.reportValidity()) return;

    const fileInputs = [...form.querySelectorAll('input[type="file"]')];
    for (const input of fileInputs) {
      if (input.files[0].size > 10 * 1024 * 1024) return fail(`${input.files[0].name} is larger than 10 MB.`);
    }

    // POST /api/halls/bookings — the fields and the 3 files together (multipart/form-data)
    const request = new FormData();
    request.append("hallId", bookingHall.id);
    ["organization", "contactName", "email", "phone", "eventType", "eventDate", "attendees", "eventTime", "description"]
      .forEach(name => request.append(name, form.elements[name].value.trim()));
    fileInputs.forEach(input => { request.append("files", input.files[0]); request.append("labels", input.dataset.label); });

    const btn = byId("hbvBookSubmit"); btn.disabled = true;
    try { await Api.upload("/api/halls/bookings", request); }
    catch (err) { fail(err.message); return; }
    finally { btn.disabled = false; }

    form.reset();
    form.querySelectorAll(".hbv-upload em").forEach(el => el.textContent = "Choose file");
    close(byId("hbvBookDialog"));
    if (typeof window.reloadHallBookings === "function") await window.reloadHallBookings();
    navigate("hall-bookings");
    if (typeof bloodBurst === "function") bloodBurst("#13895f");
    notify(`Request sent for ${bookingHall.name}. You can pay here once it is approved.`);
  });

  // Show the chosen file name
  byId("hbvBookForm").querySelectorAll('input[type="file"]').forEach(input => input.addEventListener("change", () => {
    const label = input.parentElement.querySelector("em");
    label.textContent = input.files[0]?.name || "Choose file";
    input.parentElement.classList.toggle("has-file", !!input.files[0]);
  }));

  /* ---------- Events ---------- */
  ["hbvSearch"].forEach(id => byId(id).addEventListener("input", render));
  ["hbvGovernorate", "hbvEvent", "hbvCapacity", "hbvSort"].forEach(id => byId(id).addEventListener("change", render));
  byId("hbvReset").addEventListener("click", () => {
    ["hbvSearch", "hbvGovernorate", "hbvEvent", "hbvCapacity"].forEach(id => byId(id).value = "");
    render();
  });
  document.addEventListener("click", e => {
    if (e.target.closest("[data-go-browse]")) { navigate("hall-browse"); return; }
    if (e.target.closest("[data-back-bookings]")) { navigate("hall-bookings"); return; }
    const details = e.target.closest("[data-hbv-details]"); if (details) { showDetails(details.dataset.hbvDetails); return; }
    const book = e.target.closest("[data-hbv-book]"); if (book) { startBooking(book.dataset.hbvBook); return; }
  });
  ["hbvDetailsDialog", "hbvBookDialog"].forEach(id => byId(id).addEventListener("click", e => {
    if (e.target.closest("[data-hbv-close]") || e.target === byId(id)) close(byId(id));
  }));

  render();
  loadHalls();
  // A link like /Hospital#hall-browse opens this section directly
  // (also when we are already on the dashboard and only the "#..." part changes)
  const openFromHash = () => { if (["#hall-browse", "#hall-bookings"].includes(location.hash)) navigate(location.hash.slice(1)); };
  openFromHash();
  window.addEventListener("hashchange", openFromHash);
})();

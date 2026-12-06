/* =====================================================================
   BloodLink — Venue booking page (/Hall)

   Data from the server:
     GET  /api/halls                      the halls            (HallsController.cs)
     POST /api/halls/bookings             book a hall          (form + 3 documents)
     GET  /api/halls/bookings/mine        my booking requests
     POST /api/venues/requests            "List your venue"    (VenueRequestsController.cs)
     GET  /api/venues/requests/mine       my venue requests
   ===================================================================== */
let halls = [];          // GET /api/halls
let myRequests = [];     // GET /api/halls/bookings/mine   (only when signed in)
let myVenues = [];       // GET /api/venues/requests/mine  (only when signed in)
const $ = id => document.getElementById(id);
let selectedPaymentRequest = null;

/* ---------------- Small helpers ---------------- */
function money(value) { return `${value} JOD`; }
function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function showToast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(showToast.timer);
  // Long messages stay a bit longer so there is time to read them
  showToast.timer = setTimeout(() => $("toast").classList.remove("show"), Math.max(3600, message.length * 70));
}
function openModal(id) { $(id).classList.remove("hidden"); document.body.style.overflow = "hidden"; }
function closeModal(id) {
  $(id).classList.add("hidden");
  if (document.querySelectorAll(".modal-backdrop:not(.hidden)").length === 0) document.body.style.overflow = "";
}
// A new hall has no reviews yet → show "New" instead of ★ 0
function ratingHtml(h) { return h.rating > 0 ? `<span class="rating">★ ${h.rating}</span>` : `<span class="rating new">● New</span>`; }

/* ---------------- Load data ---------------- */
async function loadHalls() {
  try { halls = await Api.get("/api/halls"); } catch (err) { showToast(err.message); }
  renderHalls();
  renderStats();
}
async function loadRequests() {
  if (!Api.isLoggedIn()) return;
  try {
    [myRequests, myVenues] = await Promise.all([Api.get("/api/halls/bookings/mine"), Api.get("/api/venues/requests/mine")]);
  } catch { /* not important — the lists stay empty */ }
  renderRequests();
}

/* ---------------- Hero numbers (real data) ---------------- */
function renderStats() {
  $("statVenues").textContent = halls.length;
  $("statCities").textContent = new Set(halls.map(h => h.governorate)).size;
  $("statCapacity").textContent = halls.length ? Math.max(...halls.map(h => h.capacity)) : 0;
}

/* ---------------- Venue cards ---------------- */
function renderHalls() {
  let rows = [...halls];
  const q = $("searchInput").value.trim().toLowerCase();
  const gov = $("governorateFilter").value, entity = $("entityFilter").value, event = $("eventFilter").value;
  const capacity = Number($("capacityFilter").value || 0);
  rows = rows.filter(h =>
    (!q || [h.name, h.location, h.governorate, h.entity].some(v => v.toLowerCase().includes(q))) &&
    (!gov || h.governorate === gov) && (!entity || h.entity === entity) &&
    (!event || h.events.includes(event)) && (!capacity || h.capacity >= capacity));

  const sort = $("sortFilter").value;
  if (sort === "priceLow") rows.sort((a, b) => a.price - b.price);
  if (sort === "capacity") rows.sort((a, b) => b.capacity - a.capacity);

  $("resultsCount").textContent = rows.length;
  $("hallGrid").innerHTML = rows.map(h => `<article class="hall-card">
    <div class="hall-image"><img src="${esc(h.image)}" alt="${esc(h.name)}" loading="lazy">${h.tag ? `<span class="image-tag ${h.tagClass}">${esc(h.tag)}</span>` : ""}<button class="favorite" type="button" aria-label="Add to favorites" data-favorite="${h.id}">♡</button></div>
    <div class="hall-body">
      <div class="hall-title-row"><h3>${esc(h.name)}</h3>${ratingHtml(h)}</div>
      <div class="hall-location"><span>●</span>${esc(h.location)} · ${esc(h.entity)}</div>
      <p class="hall-desc">${esc(h.description)}</p>
      <div class="hall-meta">
        <div class="meta-item"><span>♙</span><b>${h.capacity}</b><small>people</small></div>
        <div class="meta-item"><span>▣</span><b>${h.events.map(esc).join(", ")}</b><small>event types</small></div>
        <div class="meta-item"><span>✓</span><b>Equipment</b><small>${esc(h.features[0] || "Basic")}</small></div>
      </div>
      <div class="hall-footer"><div class="price"><b>${h.price}</b> <em>JOD</em><small>per event / day</small></div><button class="details-btn" type="button" data-details="${h.id}">Details</button><button class="book-btn" type="button" data-book="${h.id}">Book venue →</button></div>
    </div></article>`).join("");
  $("noResults").classList.toggle("hidden", rows.length !== 0);
  $("hallGrid").classList.toggle("hidden", rows.length === 0);
}

/* ---------------- Venue details (popup) ---------------- */
function showDetails(id) {
  const h = halls.find(x => x.id === Number(id));
  if (!h) return;
  // 3 parts: the photo with the name on it · details (scrolls) · price + buttons (always visible)
  $("detailsBody").innerHTML = `
    <div class="details-hero">
      <img src="${esc(h.image)}" alt="${esc(h.name)}">
      ${h.tag ? `<span class="image-tag ${h.tagClass}">${esc(h.tag)}</span>` : ""}
      <div class="details-hero-text">
        <span class="eyebrow">${esc(h.entity)} · ${esc(h.governorate)}</span>
        <h2 id="detailsTitle">${esc(h.name)}</h2>
        <div class="hall-location"><span>●</span>${esc(h.location)}</div>
      </div>
    </div>
    <div class="details-scroll">
      <p>${esc(h.description)}</p>
      <div class="details-facts">
        <div class="details-fact"><i>♙</i><div><span>Capacity</span><b>${h.capacity} people</b></div></div>
        <div class="details-fact"><i>★</i><div><span>Rating</span><b>${h.rating > 0 ? h.rating + " / 5" : "New venue"}</b></div></div>
        <div class="details-fact"><i>▣</i><div><span>Event types</span><b>${h.events.length} types</b></div></div>
        <div class="details-fact"><i>✓</i><div><span>Facilities</span><b>${h.features.length} included</b></div></div>
      </div>
      <div class="details-columns">
        <div><h4>Suitable for</h4><div class="details-tags">${h.events.map(e => `<span>${esc(e)}</span>`).join("")}</div></div>
        <div><h4>Facilities</h4><div class="details-tags green">${h.features.map(f => `<span>✓ ${esc(f)}</span>`).join("") || "<span>Basic equipment</span>"}</div></div>
      </div>
    </div>
    <div class="details-foot">
      <div class="details-price"><b>${h.price}</b><em>JOD</em><small>per event / day</small></div>
      <button type="button" class="outline-btn" data-close="detailsModal">Close</button>
      <button type="button" class="primary-btn" data-book="${h.id}">Book this venue <span>→</span></button>
    </div>`;
  openModal("detailsModal");
}

/* ---------------- Booking ---------------- */
function startBooking(id) {
  if (!Api.isLoggedIn()) { showToast("Please sign in to book a venue."); setTimeout(() => Api.requireLogin(), 900); return; }
  const hall = halls.find(h => h.id === Number(id));
  if (!hall) return;
  closeModal("detailsModal");
  $("selectedHallId").value = hall.id;
  $("selectedHallName").textContent = `${hall.name} · ${hall.governorate} · ${money(hall.price)}`;
  const minDate = new Date(); minDate.setDate(minDate.getDate() + 1);
  $("bookingForm").elements.eventDate.min = minDate.toISOString().slice(0, 10);
  openModal("bookingModal");
}

/* ---------------- My Requests (2 tabs: bookings + my venues) ---------------- */
function statusInfo(status) {
  if (status === "Pending approval") return ["Pending approval", ""];
  if (status === "Approved") return ["Approved", "approved"];
  if (status === "Paid") return ["Paid · Booking confirmed", "paid"];
  if (status === "Completed") return ["Completed", "paid"];
  return ["Rejected", "rejected"];
}
function venueStatusInfo(status) {
  if (status === "Pending") return ["Under review", ""];
  if (status === "Approved") return ["Approved · Listed on the site", "approved"];
  return ["Rejected", "rejected"];
}
function renderRequests() {
  $("requestCount").textContent = myRequests.length + myVenues.length;
  $("bookingTabCount").textContent = myRequests.length;
  $("venueTabCount").textContent = myVenues.length;

  // Bookings
  $("requestsList").innerHTML = myRequests.length
    ? myRequests.map(r => {
        const [label, cls] = statusInfo(r.status);
        return `<article class="request-card"><div><h3>${esc(r.hallName)}</h3><p>Request ID: ${esc(r.id)} · ${esc(r.eventDate)} · ${esc(r.organization)}</p><p style="margin-top:5px">Booking fee: ${money(r.price)}</p></div><span class="request-status ${cls}">${label}</span>
          ${r.adminNote && r.status !== "Pending approval" ? `<p class="request-note">${esc(r.adminNote)}</p>` : ""}
          ${r.status === "Approved" ? `<div class="request-actions"><button class="small-btn pay" data-pay="${esc(r.id)}">Pay and confirm booking</button></div>` : ""}</article>`;
      }).join("")
    : '<div class="empty-requests">No booking requests yet.<br>Your request will appear here after you choose a venue and submit the documents.</div>';

  // My venues ("List your venue" requests)
  $("venueRequestsList").innerHTML = myVenues.length
    ? myVenues.map(v => {
        const [label, cls] = venueStatusInfo(v.status);
        return `<article class="request-card venue-request"><img class="venue-thumb" data-photo-of="${esc(v.number)}" alt=""><div><h3>${esc(v.name)}</h3><p>${esc(v.id)} · ${esc(v.governorate)} · ${v.capacity} people · ${money(v.price)}</p><p style="margin-top:5px">Sent ${new Date(v.createdAt).toLocaleDateString("en-GB")}</p></div><span class="request-status ${cls}">${label}</span>
          ${v.note ? `<p class="request-note">${esc(v.note)}</p>` : ""}
          ${v.status === "Approved" ? `<div class="request-actions"><a class="small-btn" href="#halls" data-close-requests>See it on the page</a></div>` : ""}</article>`;
      }).join("")
    : `<div class="empty-requests">You haven't listed a venue yet.<br><button class="small-btn pay" type="button" data-list-venue style="margin-top:12px">＋ List your venue</button></div>`;
  loadVenueThumbs();
}
// The photo of a venue that is not approved yet needs our token → load it with Api.file
async function loadVenueThumbs() {
  for (const img of document.querySelectorAll("[data-photo-of]")) {
    try { img.src = URL.createObjectURL(await Api.file(`/api/venues/photo/${img.dataset.photoOf}`)); } catch { img.remove(); }
  }
}
function showTab(tab) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab));
  $("requestsList").classList.toggle("hidden", tab !== "bookings");
  $("venueRequestsList").classList.toggle("hidden", tab !== "venues");
}

/* ---------------- List your venue (request to the conference supervisor) ---------------- */
// Signing in is NOT required to send this request.
function openVenueForm() {
  // If someone is signed in, fill the contact fields with their name and email (they can change them)
  const user = Api.getUser(), form = $("venueForm");
  if (user && !form.elements.contactName.value) form.elements.contactName.value = user.name || "";
  if (user && !form.elements.email.value) form.elements.email.value = user.email || "";
  closeModal("requestsModal");
  openModal("venueModal");
}

// Show the chosen photo before sending it
$("venueForm").elements.photo.addEventListener("change", e => {
  const file = e.target.files[0], box = $("photoPreview");
  box.classList.toggle("hidden", !file);
  if (file) box.querySelector("img").src = URL.createObjectURL(file);
});

$("venueForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!form.reportValidity()) return;

  const events = [...form.querySelectorAll('input[name="events"]:checked')].map(i => i.value);
  if (!events.length) { showToast("Choose at least one event type the venue supports."); $("venueEvents").scrollIntoView({ block: "center", behavior: "smooth" }); return; }

  const photo = form.elements.photo.files[0];
  const docInputs = [...form.querySelectorAll("input[data-doc]")].filter(i => i.files[0]);   // the optional one may be empty
  for (const file of [photo, ...docInputs.map(i => i.files[0])]) {
    if (file.size > 10 * 1024 * 1024) { showToast(`File ${file.name} is larger than 10MB.`); return; }
  }

  // POST /api/venues/requests — the form, the photo and the documents together (multipart/form-data)
  const request = new FormData();
  ["name", "ownerName", "entityType", "governorate", "location", "capacity", "price", "description", "contactName", "contactRole", "email", "phone"]
    .forEach(name => request.append(name, form.elements[name].value.trim()));
  events.forEach(v => request.append("events", v));
  form.querySelectorAll('input[name="features"]:checked').forEach(i => request.append("features", i.value));
  request.append("photo", photo);
  docInputs.forEach(input => {
    request.append("files", input.files[0]);
    request.append("labels", input.parentElement.querySelector("b").textContent.replace("*", "").trim());
  });

  const btn = form.querySelector('[type="submit"]'); btn.disabled = true;
  let sent;
  try { sent = await Api.upload("/api/venues/requests", request); }
  catch (err) { showToast(err.message); return; }
  finally { btn.disabled = false; }

  const email = form.elements.email.value.trim();
  form.reset();
  form.querySelectorAll(".file-name").forEach(el => el.textContent = "Choose a file");
  $("photoPreview").classList.add("hidden");
  closeModal("venueModal");

  if (Api.isLoggedIn()) {
    // Signed in → show the request in "My Requests" → "My venues"
    await loadRequests();
    showTab("venues");
    openModal("requestsModal");
    showToast("Your venue was sent to the conference supervisor. You will see the decision here.");
  } else {
    // Guest → there is no "My Requests", so tell them how they will hear back
    showToast(`Request ${sent.id} was sent to the conference supervisor. We will contact you at ${email}.`);
  }
});

/* ---------------- Payment (Visa with Stripe, stripe-pay.js) ---------------- */
let hallCard = null;   // the card field is created the first time
function openPayment(id) {
  const r = myRequests.find(x => x.id === id);
  if (!r || r.status !== "Approved") return;
  selectedPaymentRequest = id;
  $("paymentHallName").textContent = r.hallName;
  $("paymentAmount").textContent = money(r.price);
  $("hallPayError").hidden = true;
  openModal("paymentModal");
  if (hallCard) hallCard.clear();
  else StripePay.mount($("hallCard"), $("hallPayError")).then(c => { hallCard = c; })
    .catch(e => { $("hallPayError").hidden = false; $("hallPayError").textContent = e.message; $("confirmPayment").disabled = true; });
}
$("confirmPayment").addEventListener("click", async () => {
  if (!selectedPaymentRequest || !hallCard) return;
  const r = myRequests.find(x => x.id === selectedPaymentRequest);
  if (!r || r.status !== "Approved") return;
  const btn = $("confirmPayment"), label = btn.textContent;
  btn.disabled = true; btn.textContent = "Processing payment…";
  // POST /api/payments/hall-booking/{id} — Visa only, the server takes the price from the database.
  try {
    const result = await hallCard.pay(`/api/payments/hall-booking/${encodeURIComponent(r.id)}`);
    closeModal("paymentModal"); hallCard.clear(); await loadRequests();
    showToast(`Paid with Visa •••• ${result.last4}. Your booking is confirmed.`);
  } catch (err) { $("hallPayError").hidden = false; $("hallPayError").textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = label; }
});

/* ---------------- Booking form ---------------- */
$("bookingForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!form.reportValidity()) return;
  const fd = new FormData(form);
  const fileInputs = [...form.querySelectorAll('input[type="file"]')];
  for (const input of fileInputs) {
    const file = input.files[0];
    if (!file) { showToast("Please attach all required documents."); return; }
    if (file.size > 10 * 1024 * 1024) { showToast(`File ${file.name} is larger than 10MB.`); return; }
  }
  const hall = halls.find(h => h.id === Number($("selectedHallId").value));

  // POST /api/halls/bookings — the form AND the 3 files are sent together (multipart/form-data).
  const request = new FormData();
  request.append("hallId", hall.id);
  ["organization", "contactName", "email", "phone", "eventType", "eventDate", "attendees", "eventTime", "description"].forEach(name => request.append(name, fd.get(name) || ""));
  fileInputs.forEach(input => {
    request.append("files", input.files[0]);                                                                  // the file itself
    request.append("labels", input.parentElement.querySelector("b").textContent.replace("*", "").trim());   // its name, e.g. "Event plan"
  });

  const submitBtn = form.querySelector('[type="submit"]'); submitBtn.disabled = true;
  try { await Api.upload("/api/halls/bookings", request); }
  catch (err) { showToast(err.message); return; }
  finally { submitBtn.disabled = false; }

  form.reset();
  form.querySelectorAll(".file-name").forEach(el => el.textContent = "Choose a file");
  closeModal("bookingModal");
  await loadRequests();
  showTab("bookings");
  openModal("requestsModal");
  showToast("Your request has been submitted. Your documents will be reviewed before payment is enabled.");
});

/* ---------------- Filters ---------------- */
$("searchInput").addEventListener("input", renderHalls);
["governorateFilter", "entityFilter", "eventFilter", "capacityFilter", "sortFilter"].forEach(id => $(id).addEventListener("change", renderHalls));
function resetFilters() {
  ["searchInput", "governorateFilter", "entityFilter", "eventFilter", "capacityFilter"].forEach(id => $(id).value = "");
  $("sortFilter").value = "recommended";
  renderHalls();
}
$("resetFilters").addEventListener("click", resetFilters);
$("resetEmpty").addEventListener("click", resetFilters);

/* ---------------- Clicks anywhere on the page ---------------- */
document.addEventListener("click", e => {
  const t = e.target;
  if (t.closest("[data-list-venue]")) { openVenueForm(); return; }
  const book = t.closest("[data-book]"); if (book) { startBooking(book.dataset.book); return; }
  const details = t.closest("[data-details]"); if (details) { showDetails(details.dataset.details); return; }
  const fav = t.closest("[data-favorite]");
  if (fav) { fav.classList.toggle("selected"); fav.textContent = fav.classList.contains("selected") ? "♥" : "♡"; return; }
  const pay = t.closest("[data-pay]"); if (pay) { openPayment(pay.dataset.pay); return; }
  const tab = t.closest("[data-tab]"); if (tab) { showTab(tab.dataset.tab); return; }
  if (t.closest("[data-close-requests]")) { closeModal("requestsModal"); return; }
  const close = t.closest("[data-close]"); if (close) { closeModal(close.dataset.close); return; }
  if (t.classList.contains("modal-backdrop")) closeModal(t.id);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(m => closeModal(m.id));
});
// Show the chosen file name next to each upload row
document.querySelectorAll('input[type="file"]').forEach(input => input.addEventListener("change", () => {
  const name = input.parentElement.querySelector(".file-name");
  if (name) name.textContent = input.files[0]?.name || "Choose a file";
}));
$("myBookingsBtn").addEventListener("click", async () => {
  if (!Api.isLoggedIn()) { showToast("Please sign in to see your requests."); return; }
  await loadRequests();
  openModal("requestsModal");
});

/* ---------------- Navbar: profile menu + shadow when scrolling ---------------- */
(function profileMenu() {
  const menu = $("profileMenu"), toggle = $("profileMenuToggle"), dropdown = $("profileDropdown");
  const setOpen = open => { dropdown.hidden = !open; menu.classList.toggle("is-open", open); toggle.setAttribute("aria-expanded", String(open)); };
  toggle.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); setOpen(dropdown.hidden); });
  dropdown.addEventListener("click", e => e.stopPropagation());
  document.addEventListener("click", e => { if (!menu.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !dropdown.hidden) { setOpen(false); toggle.focus(); } });
})();
window.addEventListener("scroll", () => document.querySelector(".topbar").classList.toggle("scrolled", scrollY > 10), { passive: true });

/* ---------------- This page does not need "Find Donors" in the navbar ---------------- */
document.querySelectorAll('.main-nav a[href="/Donor/Search"]').forEach(link => link.remove());

/* ---------------- Start ---------------- */
renderHalls(); renderRequests(); loadHalls(); loadRequests();
// A link like /Hall#list-venue opens the form directly
if (location.hash === "#list-venue") openVenueForm();

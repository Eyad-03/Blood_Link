/* =====================================================================
   BloodLink — "List your venue" page (/Hall/List)

   A hall owner sends a request to the conference supervisor to add a hall.
   Signing in is NOT required.
     POST /api/venues/requests   the form + photo + documents (VenueRequestsController.cs)
   When the supervisor approves it, the hall appears in the hospital dashboard → "Book a hall".
   ===================================================================== */
const $ = id => document.getElementById(id);
const form = $("venueForm");

function showToast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(showToast.timer);
  // Long messages stay a bit longer so there is time to read them
  showToast.timer = setTimeout(() => $("toast").classList.remove("show"), Math.max(3600, message.length * 70));
}

// If someone is signed in, fill the contact fields with their name and email (they can change them)
const user = Api.isLoggedIn() ? Api.getUser() : null;
if (user) {
  form.elements.contactName.value = user.name || "";
  form.elements.email.value = user.email || "";
}

// Show the chosen file name next to each upload row
form.querySelectorAll('input[type="file"]').forEach(input => input.addEventListener("change", () => {
  const name = input.parentElement.querySelector(".file-name");
  if (name) name.textContent = input.files[0]?.name || "Choose a file";
}));

// Show the chosen photo before sending it
form.elements.photo.addEventListener("change", e => {
  const file = e.target.files[0], box = $("photoPreview");
  box.classList.toggle("hidden", !file);
  if (file) box.querySelector("img").src = URL.createObjectURL(file);
});

form.addEventListener("submit", async e => {
  e.preventDefault();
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

  // Show the "request sent" card
  $("venueDoneText").textContent = `Request ${sent.id} for “${form.elements.name.value.trim()}” was sent to the conference supervisor. `
    + `They will review the details and documents and contact you at ${form.elements.email.value.trim()}.`;
  form.reset();
  form.querySelectorAll(".file-name").forEach(el => el.textContent = "Choose a file");
  $("photoPreview").classList.add("hidden");
  $("venueFormCard").classList.add("hidden");
  $("venueDone").classList.remove("hidden");
  window.scrollTo({ top: $("venueDone").offsetTop - 100, behavior: "smooth" });
});

// "List another venue" → show the empty form again
$("venueAnother").addEventListener("click", () => {
  if (user) { form.elements.contactName.value = user.name || ""; form.elements.email.value = user.email || ""; }
  $("venueDone").classList.add("hidden");
  $("venueFormCard").classList.remove("hidden");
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

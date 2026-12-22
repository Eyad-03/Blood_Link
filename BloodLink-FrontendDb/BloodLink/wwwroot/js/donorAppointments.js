/* =====================================================================
   BloodLink — Donation appointments (donor side)
   Donor books a visit, answers a quick eligibility check, and the hospital
   approves it with a confirmed date and time (/Hospital → Appointments).
   Data is saved on the server (Controllers/Api/AppointmentsController.cs):
     GET /api/facilities, GET /api/appointments/mine, POST /api/appointments,
     PUT /api/appointments/{id}/cancel, POST /api/appointments/notified
   ===================================================================== */
const $ = id => document.getElementById(id);
Api.requireLogin(["Donor"]);
const DRAFT_KEY = "bloodlinkDonorProfileDraft";
const MIN_WEIGHT = 50, MIN_AGE = 18, MAX_AGE = 65, BOOK_AHEAD_DAYS = 60;
const WAIT_DAYS = 90;   // ~3 months rest after a donation (the server uses the same rule)

/* Verified hospitals / centers — loaded from GET /api/facilities */
let FACILITIES = [];
const facilityById = id => FACILITIES.find(f => f.id === id);

/* ---------- storage ---------- */
const read = (k, fb) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb } catch { return fb } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } };
/* My appointments — loaded from GET /api/appointments/mine */
let all = [];
const mine = () => [...all].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
async function loadAppointments() {
  try { all = await Api.get("/api/appointments/mine"); } catch (err) { toast(err.message); }
  render();
}

/* ---------- helpers ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const parseDay = s => new Date(s + "T12:00:00");
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d) };
const fmtDate = (s, long) => { if (!s) return "—"; const d = parseDay(s); return Number.isNaN(d.getTime()) ? esc(s) : d.toLocaleDateString("en-GB", long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" }) };
const fmtTime = t => { if (!/^\d{2}:\d{2}$/.test(t || "")) return "—"; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}` };
const isFriday = s => parseDay(s).getDay() === 5;
let toastTimer;
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3800) }
const STATUS = { Pending: ["pending", "Awaiting approval"], Approved: ["accepted", "Confirmed"], Declined: ["declined", "Declined"], Completed: ["completed", "Completed"], Cancelled: ["cancelled", "Cancelled"] };

/* ---------- form state ---------- */
const form = $("bookingForm");
let facilityId = "";
let restUntil = "";   // yyyy-MM-dd when the donor may donate again ("" = not resting) — from /api/profile
let calYear = new Date().getFullYear(), calMonth = new Date().getMonth();   // month shown in the calendar
const val = n => (form.elements[n]?.value ?? "").trim();
const radio = n => form.querySelector(`input[name="${n}"]:checked`)?.value || "";

function renderFacilities() {
  $("facilityList").innerHTML = FACILITIES.map(f => `<label class="bk-place${f.id === facilityId ? " on" : ""}">
    <input type="radio" name="facility" value="${esc(f.id)}"${f.id === facilityId ? " checked" : ""}>
    <span class="ap-fac-icon">${f.type === "Hospital" ? "✚" : "♥"}</span>
    <span><b>${esc(f.name)}</b><small>${esc(f.type)} · ${esc(f.city)}</small><em>${fmtTime(f.open)} – ${fmtTime(f.close)}</em></span></label>`).join("");
}
function renderTimes() {
  const box = $("apSlots"), keep = $("apTime").value, f = facilityById(facilityId);
  if (!f) { box.innerHTML = '<p class="bk-empty">Choose a place first to see its times.</p>'; $("apTime").value = ""; return; }
  const [oh, om] = f.open.split(":").map(Number), [ch, cm] = f.close.split(":").map(Number);
  let mins = oh * 60 + om; const end = ch * 60 + cm - 30, out = [];
  for (; mins <= end; mins += 30) { const t = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; out.push(`<button type="button" class="bk-slot${t === keep ? " sel" : ""}" aria-pressed="${t === keep}" data-time="${t}">${fmtTime(t)}</button>`) }
  box.innerHTML = out.join("");
  if (!out.some(x => x.includes(`data-time="${keep}"`))) $("apTime").value = "";
}

/* ---------- calendar (Sunday first; Fridays and out-of-range days are greyed out) ---------- */
function renderCalendar() {
  const sel = $("apDate").value, { min, max } = dateRange(), first = new Date(calYear, calMonth, 1);
  const days = new Date(calYear, calMonth + 1, 0).getDate();
  const monthName = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const prevOk = ymd(new Date(calYear, calMonth, 0)) >= min, nextOk = ymd(new Date(calYear, calMonth + 1, 1)) <= max;
  let cells = ["S", "M", "T", "W", "T", "F", "S"].map(d => `<span class="cal-h">${d}</span>`).join("");
  for (let i = 0; i < first.getDay(); i++) cells += '<span class="cal-x"></span>';
  for (let n = 1; n <= days; n++) {
    const d = ymd(new Date(calYear, calMonth, n)), bad = !!dateProblem(d);
    cells += bad ? `<span class="cal-d off">${n}</span>` : `<button type="button" class="cal-d ok${d === sel ? " sel" : ""}" aria-pressed="${d === sel}" data-day="${d}">${n}</button>`;
  }
  $("apCal").innerHTML = `<div class="cal-head"><b>${monthName}</b><span><button type="button" class="cal-nav" data-cal-nav="-1"${prevOk ? "" : " disabled"} aria-label="Previous month">‹</button><button type="button" class="cal-nav" data-cal-nav="1"${nextOk ? "" : " disabled"} aria-label="Next month">›</button></span></div><div class="cal-grid">${cells}</div>`;
}
/* ---------- progress: which tiles are done? ---------- */
function setChip(id, done, text) { const c = $(id); c.textContent = done ? "✓ " + text : text; c.className = "bk-chip" + (done ? " done" : ""); }
function detailsDone() { return !!val("name") && /^[+\d][\d\s-]{6,}$/.test(val("phone")) && !!val("type") && val("age") !== "" && val("weight") !== ""; }
function healthLeft() { return ["well", "meds", "travel", "procedure"].filter(n => !radio(n)).length; }
function renderProgress(e) {
  const f = facilityById(facilityId), d = val("date"), t = val("time"), left = healthLeft();
  setChip("chipWhere", !!f, f ? "Done" : "Choose one");
  setChip("chipDay", !!d, d ? shortDay(d) : "Choose a day");
  setChip("chipTime", !!t, t ? fmtTime(t) : "Choose a time");
  setChip("chipDetails", detailsDone(), detailsDone() ? "Done" : "Not finished");
  setChip("eligChip", !left, left ? `${left} left` : "Done");
  if (e.state === "blocked" || (!left && e.state === "review")) { $("eligChip").textContent = ELIG_LABEL[e.state]; $("eligChip").className = "bk-chip " + e.state; }

  const done = [!!f, !!d, !!t, detailsDone(), !left].filter(Boolean).length;
  $("heroCount").textContent = `${done}/5`;
  $("heroRing").style.setProperty("--p", done * 20 + "%");
  const first = (val("name") || Api.getUser()?.name || "").split(" ")[0], who = first ? `, ${first}` : "";
  let title = `Ready to donate${who}?`, text = "Fill the tiles, then send when all five are ticked.";
  if (restUntil && restUntil > todayStr()) { title = `Time to rest${who}`; text = `You donated recently. You can book a day from ${fmtDate(restUntil)}.`; }
  if (e.state === "blocked") { title = "You can't book right now"; text = e.blockers[0]; }
  else if (done === 5) { title = `You're all set${who}`; text = e.state === "review" ? "The center will review your health answers before approving." : "Check your booking, then send it."; }
  $("heroTitle").textContent = title; $("heroText").textContent = text;

  // dark tile: what the donor has picked so far
  const when = [d && parseDay(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" }), t && fmtTime(t)].filter(Boolean).join(", ");
  const rest = [f && `${f.name}, ${f.city}`, val("name"), val("type")].filter(Boolean).join(" · ");
  $("bookSummary").innerHTML = `<h2>${when || "Your booking"}</h2><p>${esc(rest) || "Your choices show up here."}</p>`;
}
const shortDay = s => parseDay(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
function refreshPicks() { renderCalendar(); renderTimes(); updateDateHint(); renderEligibility(); }

function dateRange() { const min = addDays(todayStr(), 1); return { min, max: addDays(todayStr(), BOOK_AHEAD_DAYS) } }
function dateProblem(d) {
  const { min, max } = dateRange();
  if (!d) return "";
  if (d < min) return "Choose a date from tomorrow onwards.";
  if (d > max) return `Appointments can be booked up to ${BOOK_AHEAD_DAYS} days ahead.`;
  if (restUntil && d < restUntil) return `You can donate again from ${fmtDate(restUntil)}.`;
  if (isFriday(d)) return "Centers are closed on Fridays. Please pick another day.";
  return "";
}
function updateDateHint() {
  const { max } = dateRange(), d = val("date"), p = dateProblem(d), el = $("dateHint");
  el.textContent = p || `Closed on Fridays. You can book up to ${fmtDate(max)}.`;
  el.classList.toggle("bad", !!p);
}

/* ---------- eligibility ---------- */
function evaluate() {
  const age = Number(val("age")), weight = Number(val("weight")), last = val("lastDonation"), appt = val("date");
  const blockers = [], flags = [];
  if (val("age") !== "") {
    if (age < MIN_AGE) blockers.push(`Donors must be at least ${MIN_AGE} years old.`);
    else if (age > MAX_AGE) blockers.push(`First-time donation is not allowed after ${MAX_AGE}. Please ask the center.`);
  }
  if (val("weight") !== "" && weight < MIN_WEIGHT) blockers.push(`Donors must weigh at least ${MIN_WEIGHT} kg.`);
  if (last) {
    const t = todayStr();
    if (last > t) blockers.push("Your last donation date can't be in the future.");
    else {
      const from = addDays(last, WAIT_DAYS);
      if (from > t) blockers.push(`You donated recently. You can donate again from ${fmtDate(from)} (${WAIT_DAYS} days after your last donation).`);
      else if (appt && appt < from) blockers.push(`Choose a date on or after ${fmtDate(from)}.`);
    }
  }
  if (radio("well") === "no") flags.push("Not feeling well today");
  if (radio("meds") === "yes") flags.push("Takes medication" + (val("medsDetail") ? `: ${val("medsDetail")}` : ""));
  if (radio("travel") === "yes") flags.push("Travelled abroad in the last 3 months" + (val("travelDetail") ? `: ${val("travelDetail")}` : ""));
  if (radio("procedure") === "yes") flags.push("Tattoo, piercing, surgery or dental work in the last 6 months");
  const answered = val("age") !== "" && val("weight") !== "" && ["well", "meds", "travel", "procedure"].every(radio);
  let state = "idle";
  if (blockers.length) state = "blocked"; else if (answered) state = flags.length ? "review" : "ok";
  return { state, blockers, flags, answered };
}
const ELIG_LABEL = { idle: "Not checked yet", ok: "Looks eligible", review: "Needs hospital review", blocked: "Not eligible right now" };
function renderEligibility() {
  const e = evaluate();
  const out = [];
  e.blockers.forEach(b => out.push(`<li class="bad">${esc(b)}</li>`));
  e.flags.forEach(f => out.push(`<li class="warn">${esc(f)}</li>`));
  let head = "";
  if (e.state === "ok") head = "<b>Great, you look eligible.</b><p>The center will still confirm on the day.</p>";
  else if (e.state === "review") head = "<b>You can still book.</b><p>The hospital will review these answers before approving your time:</p>";
  else if (e.state === "blocked") head = "<b>You can't book right now.</b><p>Please check the following:</p>";
  const box = $("eligResult"); box.dataset.state = e.state; box.hidden = e.state === "idle" && !out.length;
  box.innerHTML = head + (out.length ? `<ul>${out.join("")}</ul>` : "");
  $("submitBtn").disabled = e.state === "blocked";
  $("submitBtn").title = e.state === "blocked" ? "Fix the eligibility issues first" : "";
  renderProgress(e);
  return e;
}

/* ---------- submit ---------- */
function fail(msg, el) {
  const box = $("formError"); box.textContent = msg; box.hidden = false;
  box.scrollIntoView({ behavior: "smooth", block: "center" });
  el?.focus?.({ preventScroll: true });
}
async function submitBooking(ev) {
  ev.preventDefault();
  $("formError").hidden = true;
  const f = facilityById(facilityId);
  if (!f) return fail("Please choose a hospital or donation center.");
  if (!val("name")) return fail("Please enter your full name.", form.elements.name);
  if (!/^[+\d][\d\s-]{6,}$/.test(val("phone"))) return fail("Please enter a valid phone number.", form.elements.phone);
  if (val("email") && !/^\S+@\S+\.\S+$/.test(val("email"))) return fail("Please enter a valid email address.", form.elements.email);
  if (!val("type")) return fail("Please select your blood type.", form.elements.type);
  if (!val("date")) return fail("Please choose your preferred date.", form.elements.date);
  const dp = dateProblem(val("date")); if (dp) return fail(dp, form.elements.date);
  if (!val("time")) return fail("Please choose your preferred time.", form.elements.time);
  const e = evaluate();
  if (e.blockers.length) return fail(e.blockers[0]);
  if (!e.answered) return fail("Please answer every eligibility question.");
  if (!form.elements.consent.checked) return fail("Please confirm that your answers are true.", form.elements.consent);
  const data = {
    facilityId: f.id,
    donor: { name: val("name"), phone: val("phone"), email: val("email"), type: val("type") },
    requestedDate: val("date"), requestedTime: val("time"), notes: val("notes"),
    eligibility: {
      age: Number(val("age")), weight: Number(val("weight")), lastDonation: val("lastDonation"),
      well: radio("well"), meds: radio("meds"), medsDetail: val("medsDetail"), travel: radio("travel"), travelDetail: val("travelDetail"), procedure: radio("procedure"),
      state: e.state, flags: e.flags
    }
  };
  // POST /api/appointments — the server returns the saved appointment.
  let rec;
  try { rec = await Api.post("/api/appointments", data); }
  catch (err) { return fail(err.message); }
  all.unshift(rec);
  write(DRAFT_KEY, { name: rec.donor.name, phone: rec.donor.phone, email: rec.donor.email, type: rec.donor.type, age: rec.eligibility.age, weight: rec.eligibility.weight, lastDonation: rec.eligibility.lastDonation });
  resetFormAfterSubmit();
  render();
  toast(`Request ${rec.id} sent to ${f.name}. You'll see the confirmed time here.`);
  setTimeout(() => $("myAppointments").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  setTimeout(() => document.querySelector(`[data-ap="${CSS.escape(rec.id)}"]`)?.classList.add("flash"), 400);
}
function resetFormAfterSubmit() {
  form.reset(); $("apDate").value = ""; $("apTime").value = "";   // hidden fields are not cleared by reset()
  facilityId = "";
  calYear = new Date().getFullYear(); calMonth = new Date().getMonth();
  document.querySelectorAll(".bk-follow").forEach(i => i.hidden = true);
  renderFacilities(); applyDraft(); refreshPicks();
}
function applyDraft() {
  const d = read(DRAFT_KEY, null); if (!d) return;
  ["name", "phone", "email", "type", "age", "weight", "lastDonation"].forEach(k => { if (d[k] !== undefined && form.elements[k]) form.elements[k].value = d[k] });
}

/* ---------- list ---------- */
function calendarLink(a) {
  const d = (a.confirmedDate || "").replace(/-/g, ""), t = (a.confirmedTime || "").replace(":", "");
  const end = (() => { const [h, m] = a.confirmedTime.split(":").map(Number), x = h * 60 + m + 45; return `${pad(Math.floor(x / 60) % 24)}${pad(x % 60)}` })();
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BloodLink//Appointments//EN", "BEGIN:VEVENT", `UID:${a.id}@bloodlink`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${d}T${t}00`, `DTEND:${d}T${end}00`, `SUMMARY:Blood donation at ${a.facilityName}`, `LOCATION:${(facilityById(a.facilityId)?.address || a.facilityName).replace(/,/g, "\\,")}`,
    "DESCRIPTION:Bring a valid ID. Eat a meal and drink water beforehand.", "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Blood donation appointment", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `bloodlink-${a.id}.ics`; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function card(a) {
  const [cls, label] = STATUS[a.status] || ["pending", a.status];
  let body = `<div class="ap-when"><span>Your request</span><b>${fmtDate(a.requestedDate)} · ${fmtTime(a.requestedTime)}</b></div>`, actions = "";
  if (a.status === "Approved") {
    body = `<div class="ap-confirm"><div class="ap-confirm-icon">✓</div><div><span>Confirmed appointment</span><b>${fmtDate(a.confirmedDate, true)}</b><strong>${fmtTime(a.confirmedTime)}</strong>${a.hospitalNote ? `<p>“${esc(a.hospitalNote)}”</p>` : ""}</div></div>
      <div class="ap-when dim"><span>You asked for</span><b>${fmtDate(a.requestedDate)} · ${fmtTime(a.requestedTime)}</b></div>`;
    actions = `<button class="primary-btn" data-cal="${esc(a.id)}">＋ Add to calendar</button><button class="small-btn" data-cancel="${esc(a.id)}">Cancel appointment</button>`;
  } else if (a.status === "Pending") {
    body += `<p class="ap-note">The center is reviewing your request. We'll show the confirmed time here as soon as it's approved.</p>`;
    actions = `<button class="small-btn" data-cancel="${esc(a.id)}">Cancel request</button>`;
  } else if (a.status === "Declined") {
    body += `<div class="ap-decline"><span>Reason from the center</span><p>${esc(a.declineReason || "No reason was given.")}</p></div>`;
    actions = `<button class="primary-btn" data-rebook="${esc(a.facilityId)}">Book another time</button>`;
  } else if (a.status === "Completed") {
    body = `<div class="ap-when"><span>Donated on</span><b>${fmtDate(a.confirmedDate || a.requestedDate)}</b></div><p class="ap-note">Thank you for saving lives. You can donate again from ${fmtDate(addDays(a.confirmedDate || a.requestedDate, WAIT_DAYS))}.</p>`;
  } else if (a.status === "Cancelled") {
    body += `<p class="ap-note">${a.cancelledBy === "hospital" ? "This appointment was cancelled by the center." : "You cancelled this request."}</p>`;
    if (a.cancelledBy === "hospital" && a.declineReason) body += `<div class="ap-decline"><span>Reason from the center</span><p>${esc(a.declineReason)}</p></div>`;
    actions = `<button class="small-btn" data-rebook="${esc(a.facilityId)}">Book again</button>`;
  }
  const meta = a.eligibility?.state === "review" ? `<span class="ap-chip warn">Sent for hospital review</span>` : "";
  return `<article class="ap-card ${cls}" data-ap="${esc(a.id)}">
    <div class="ap-card-top"><span class="ap-fac-icon">${a.facilityType === "Hospital" ? "✚" : "♥"}</span><div><b>${esc(a.facilityName)}</b><small>${esc(a.facilityType)} · ${esc(a.facilityCity || "")} · <span class="ap-id">${esc(a.id)}</span></small></div><span class="status ${cls}">${label}</span></div>
    ${body}${meta}${actions ? `<div class="ap-card-actions">${actions}</div>` : ""}</article>`;
}
/* Small tile: the next confirmed visit, or else the newest request still waiting */
function renderNext() {
  const t = todayStr(), list = mine();
  const a = list.filter(x => x.status === "Approved" && x.confirmedDate >= t).sort((x, y) => (x.confirmedDate + x.confirmedTime).localeCompare(y.confirmedDate + y.confirmedTime))[0]
    || list.find(x => x.status === "Pending");
  $("seeAll").hidden = !list.length;
  if (!a) { $("nextAppointment").innerHTML = '<p class="bk-empty">Nothing coming up. Your next visit will show here.</p>'; return; }
  const ok = a.status === "Approved", [cls, label] = STATUS[a.status];
  $("nextAppointment").innerHTML = `<div class="bk-next"><span class="ap-fac-icon">${a.facilityType === "Hospital" ? "✚" : "♥"}</span><div><b>${esc(a.facilityName)}</b><small>${shortDay(ok ? a.confirmedDate : a.requestedDate)}, ${fmtTime(ok ? a.confirmedTime : a.requestedTime)}</small></div></div>
    <div class="bk-next-foot"><span class="status ${cls}">${label}</span>${ok ? `<button type="button" class="small-btn" data-cal="${esc(a.id)}">Add to calendar</button>` : ""}</div>`;
}
function render() {
  const list = mine();
  $("listCount").textContent = list.length;
  $("apList").innerHTML = list.map(card).join("");
  $("apEmpty").classList.toggle("hidden", list.length > 0);
  renderNext();
  notifyChanges(list);
}
function notifyChanges(list) {
  const fresh = list.filter(a => a.donorNotified === false);
  if (!fresh.length) return;
  const a = fresh[0];
  if (a.status === "Approved") toast(`${a.facilityName} confirmed your appointment: ${fmtDate(a.confirmedDate)} at ${fmtTime(a.confirmedTime)}.`);
  else if (a.status === "Declined") toast(`${a.facilityName} couldn't accept your request. Open it to see the reason.`);
  else if (a.status === "Cancelled") toast(`${a.facilityName} cancelled your appointment.`);
  else if (a.status === "Completed") toast("Thank you! Your donation was marked as completed.");
  fresh.forEach(x => { x.donorNotified = true });
  Api.post("/api/appointments/notified").catch(() => { });
}

/* ---------- events ---------- */
$("facilityList").addEventListener("change", e => {
  if (e.target.name !== "facility") return;
  facilityId = e.target.value; renderFacilities(); renderTimes(); renderEligibility();
  $("facilityList").querySelector("input:checked")?.focus();
});
/* calendar: pick a day / change month; time buttons: pick a time */
$("apCal").addEventListener("click", e => {
  const nav = e.target.closest("[data-cal-nav]");
  if (nav) { const d = new Date(calYear, calMonth + Number(nav.dataset.calNav), 1); calYear = d.getFullYear(); calMonth = d.getMonth(); renderCalendar(); return; }
  const day = e.target.closest("[data-day]");
  if (day) { $("apDate").value = day.dataset.day; $("formError").hidden = true; renderCalendar(); updateDateHint(); renderEligibility(); $("apCal").querySelector(".sel")?.focus(); }
});
$("apSlots").addEventListener("click", e => {
  const b = e.target.closest("[data-time]"); if (!b) return;
  $("apTime").value = b.dataset.time; $("formError").hidden = true; renderTimes(); renderEligibility(); $("apSlots").querySelector(".sel")?.focus();
});
form.addEventListener("input", e => {
  $("formError").hidden = true; renderEligibility();
});
form.addEventListener("change", e => {
  if (["meds", "travel"].includes(e.target.name)) {
    const follow = form.elements[e.target.name + "Detail"]; if (follow) { follow.hidden = e.target.value !== "yes"; if (e.target.value === "yes") follow.focus(); else follow.value = "" }
  }
  renderEligibility();
});
form.addEventListener("submit", submitBooking);
document.addEventListener("click", e => {
  const cal = e.target.closest("[data-cal]");
  if (cal) { const a = all.find(x => x.id === cal.dataset.cal); if (a && a.confirmedDate && a.confirmedTime) { calendarLink(a); toast("Calendar file downloaded. Open it to add the reminder.") } return }
  const cancel = e.target.closest("[data-cancel]");
  if (cancel) {
    const a = all.find(x => x.id === cancel.dataset.cancel); if (!a) return;
    if (!confirm(`Cancel your ${a.status === "Approved" ? "appointment" : "request"} at ${a.facilityName}?`)) return;
    Api.put(`/api/appointments/${encodeURIComponent(a.id)}/cancel`)
      .then(() => { toast("Appointment cancelled."); return loadAppointments(); })
      .catch(err => toast(err.message));
    return;
  }
  const re = e.target.closest("[data-rebook]");
  if (re) { facilityId = re.dataset.rebook; renderFacilities(); renderTimes(); renderEligibility(); $("bookingForm").scrollIntoView({ behavior: "smooth", block: "start" }) }
});

/* ---------- init ---------- */
(function init() {
  $("apLast").max = todayStr();
  renderFacilities(); applyDraft(); refreshPicks(); render();
  // Load the hospitals list and my appointments from the server.
  Api.get("/api/facilities").then(list => { FACILITIES = list; renderFacilities(); renderTimes(); renderEligibility(); }).catch(err => toast(err.message));
  // Fill in what we already know about the donor, and block the rest period in the calendar.
  Api.get("/api/profile").then(p => {
    if (!val("name") && p.name) form.elements.name.value = p.name;
    if (!val("phone") && p.phone) form.elements.phone.value = p.phone;
    if (!val("type") && p.bloodType) form.elements.type.value = p.bloodType;
    restUntil = p.availableAgainOn || "";
    // resting donor: open the calendar on the first month he can book
    if (restUntil > todayStr() && restUntil <= dateRange().max) { const d = parseDay(restUntil); calYear = d.getFullYear(); calMonth = d.getMonth(); }
    refreshPicks();
  }).catch(() => { });
  loadAppointments();
  if (location.hash === "#my") setTimeout(() => $("myAppointments").scrollIntoView(), 50);
})();

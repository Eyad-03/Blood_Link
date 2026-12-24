/* =====================================================================
   BloodLink — Book a donation (/Donor/Appointments)
   The page and the centers are written by the server (Views/Donor/Appointments.cshtml).
   This file moves between the 5 steps, draws the days and times, and checks the
   answers quickly. The last button sends the normal form to the server, and
   DonorController checks everything again (never trust only JavaScript).
   ===================================================================== */
const $ = id => document.getElementById(id);
const MIN_WEIGHT = 50, MIN_AGE = 18, MAX_AGE = 65, BOOK_AHEAD_DAYS = 60;
const WAIT_DAYS = 90;   // ~3 months rest after a donation (the server uses the same rule)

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

/* ---------- form state ---------- */
const form = $("bookingForm");
const restUntil = form.dataset.restUntil;   // yyyy-MM-dd when the donor may donate again ("" = not resting)
let weekStart = "";   // first day shown in the week strip (yyyy-MM-dd)
let step = 0;         // 0 place, 1 day and time, 2 details, 3 health, 4 review, 5 sent
let sending = false;  // true after the form is sent, so it is not sent twice
const val = n => (form.elements[n]?.value ?? "").trim();
const radio = n => form.querySelector(`input[name="${n}"]:checked`)?.value || "";   // "true", "false" or "" (not answered)
const place = () => form.querySelector("[name=OrganizationId]:checked")?.dataset;     // the chosen center: { name, city, open, close }

function markPlace() {
  document.querySelectorAll(".bk-place").forEach(card => card.classList.toggle("on", card.querySelector("input").checked));
}
function renderTimes() {
  const box = $("apSlots"), keep = $("apTime").value, f = place();
  if (!f) { box.innerHTML = ""; $("apTime").value = ""; return; }
  const [oh, om] = f.open.split(":").map(Number), [ch, cm] = f.close.split(":").map(Number);
  const times = []; for (let m = oh * 60 + om; m <= ch * 60 + cm - 30; m += 30) times.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  if (!times.includes(keep)) $("apTime").value = "";   // the new center is closed at the old time
  const group = (title, list) => list.length ? `<h2>${title}</h2><div class="bk-slots">${list.map(t => `<button type="button" class="bk-slot${t === keep ? " sel" : ""}" aria-pressed="${t === keep}" data-time="${t}">${fmtTime(t)}</button>`).join("")}</div>` : "";
  box.innerHTML = group("Morning", times.filter(t => t < "12:00")) + group("Afternoon", times.filter(t => t >= "12:00"));
}

/* ---------- week strip: 7 days at a time; closed days can't be clicked ---------- */
function resetWeek() {
  const { min, max } = dateRange();
  weekStart = restUntil > min && restUntil <= max ? restUntil : min;   // resting donor: start at the first day he can book
}
function renderCalendar() {
  const sel = $("apDate").value, { min, max } = dateRange(), last = addDays(weekStart, 6);
  const month = d => parseDay(d).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  let days = "";
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i), x = parseDay(d), bad = !!dateProblem(d);
    days += `<button type="button" class="bk-day${d === sel ? " sel" : ""}" data-day="${d}" aria-pressed="${d === sel}"${bad ? " disabled" : ""}>${x.toLocaleDateString("en-GB", { weekday: "short" })}<b>${x.getDate()}</b></button>`;
  }
  $("apCal").innerHTML = `<div class="bk-week-head"><h2>${month(weekStart) === month(last) ? month(last) : parseDay(weekStart).toLocaleDateString("en-GB", { month: "long" }) + " – " + month(last)}</h2>
    <span><button type="button" data-week="-7" aria-label="Previous week"${weekStart <= min ? " disabled" : ""}>‹</button><button type="button" data-week="7" aria-label="Next week"${last >= max ? " disabled" : ""}>›</button></span></div>
    <div class="bk-week">${days}</div>`;
}

/* ---------- steps ---------- */
const STEP_NAMES = ["Place", "Day and time", "Your details", "Health check", "Review and send"];
const NEXT_LABELS = ["Continue to day and time", "Continue to your details", "Continue to health check", "Review booking", "Send booking request"];
const DROP_LEVELS = [206, 168, 132, 96, 58, -30];   // how high the drop is filled in each step (smaller = fuller)
const shortDay = s => parseDay(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/* What is missing in step n? Returns [message, field to focus], or null when the step is complete. */
function stepProblem(n) {
  const el = form.elements;
  if (n === 0) return place() ? null : ["Please choose a hospital or donation center."];
  if (n === 1) {
    if (!val("Date")) return ["Please choose a day."];
    if (dateProblem(val("Date"))) return [dateProblem(val("Date"))];
    return val("Time") ? null : ["Please choose a time."];
  }
  if (n === 2) {
    if (!val("FullName")) return ["Please enter your full name.", el.FullName];
    if (!/^[+\d][\d\s-]{6,}$/.test(val("Phone"))) return ["Please enter a valid phone number.", el.Phone];
    if (!val("BloodType")) return ["Please select your blood type.", el.BloodType];
    if (val("Email") && !/^\S+@\S+\.\S+$/.test(val("Email"))) return ["Please enter a valid email address.", el.Email];
    if (val("Age") === "") return ["Please enter your age.", el.Age];
    if (val("Weight") === "") return ["Please enter your weight.", el.Weight];
    const e = evaluate(); return e.blockers.length ? [e.blockers[0]] : null;   // too young, too light, donated recently…
  }
  if (n === 3) return evaluate().answered ? null : ["Please answer all four questions."];
  if (n === 4) return $("consent").checked ? null : ["Please confirm that your answers are true.", $("consent")];
  return null;
}
/* Show step n (and move the keyboard focus to its title) */
function goTo(n, focus = true) {
  step = n;
  document.querySelectorAll("[data-step]").forEach(x => { x.hidden = Number(x.dataset.step) !== n; });
  $("formError").hidden = true;
  $("stepButtons").hidden = n === 5;
  $("backBtn").hidden = n === 0;
  $("submitBtn").textContent = NEXT_LABELS[n] || "";
  renderSteps();
  if (!focus) return;
  document.querySelector(`[data-step="${n}"] h1`).focus({ preventScroll: true });
  if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ behavior: "smooth", block: "start" });
}
/* Left side (drop + list of steps) and the review table */
function renderSteps() {
  const f = place(), d = val("Date"), t = val("Time"), e = evaluate();
  const health = { ok: "Looks eligible", review: "The center will review your answers" }[e.state] || "";
  const picked = [f?.name, d && t && `${shortDay(d)}, ${fmtTime(t)}`, [val("FullName"), val("BloodType")].filter(Boolean).join(", "), health];
  [...$("stepList").children].forEach((li, i) => { li.querySelector("small").textContent = i < step ? picked[i] || "" : ""; });
  const rows = [f && `${f.name}, ${f.city}`, d && t && `${parseDay(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${fmtTime(t)}`, [val("FullName"), val("BloodType"), val("Phone")].filter(Boolean).join(", "), health];
  $("bookSummary").innerHTML = rows.map((r, i) => `<div><dt>${STEP_NAMES[i]}</dt><dd>${esc(r)}</dd><button type="button" data-go="${i}" aria-label="Change ${STEP_NAMES[i].toLowerCase()}">Change</button></div>`).join("");
  [...$("stepList").children].forEach((li, i) => {
    li.className = i < step ? "done" : i === step ? "now" : "";
    li.querySelector("i").textContent = i < step ? "✓" : i + 1;
    const b = li.querySelector("button"); b.disabled = step === 5 || i >= step;   // you can only go back from here
    if (i === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  });
  $("dropFill").style.transform = `translateY(${DROP_LEVELS[step]}px)`;
  $("dropTitle").textContent = step === 5 ? "The drop is full" : "Every step fills the drop";
  $("stepCount").textContent = step === 5 ? "All done" : `Step ${step + 1} of 5`;
  $("stepName").textContent = STEP_NAMES[step] || "Request sent";
}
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
  const { max } = dateRange(), d = val("Date"), p = dateProblem(d), el = $("dateHint");
  el.textContent = p || (restUntil > todayStr() ? `You donated recently. You can book a day from ${fmtDate(restUntil)}.` : `Closed on Fridays. You can book up to ${fmtDate(max)}.`);
  el.classList.toggle("bad", !!p);
}

/* ---------- eligibility ---------- */
function evaluate() {
  const age = Number(val("Age")), weight = Number(val("Weight")), last = val("LastDonation"), appt = val("Date");
  const blockers = [], flags = [];
  if (val("Age") !== "") {
    if (age < MIN_AGE) blockers.push(`Donors must be at least ${MIN_AGE} years old.`);
    else if (age > MAX_AGE) blockers.push(`First-time donation is not allowed after ${MAX_AGE}. Please ask the center.`);
  }
  if (val("Weight") !== "" && weight < MIN_WEIGHT) blockers.push(`Donors must weigh at least ${MIN_WEIGHT} kg.`);
  if (last) {
    const t = todayStr();
    if (last > t) blockers.push("Your last donation date can't be in the future.");
    else {
      const from = addDays(last, WAIT_DAYS);
      if (from > t) blockers.push(`You donated recently. You can donate again from ${fmtDate(from)} (${WAIT_DAYS} days after your last donation).`);
      else if (appt && appt < from) blockers.push(`Choose a date on or after ${fmtDate(from)}.`);
    }
  }
  if (radio("FeelingWell") === "false") flags.push("Not feeling well today");
  if (radio("TakesMedication") === "true") flags.push("Takes medication" + (val("MedicationDetail") ? `: ${val("MedicationDetail")}` : ""));
  if (radio("TravelledAbroad") === "true") flags.push("Travelled abroad in the last 3 months" + (val("TravelDetail") ? `: ${val("TravelDetail")}` : ""));
  if (radio("RecentProcedure") === "true") flags.push("Tattoo, piercing, surgery or dental work in the last 6 months");
  const answered = val("Age") !== "" && val("Weight") !== "" && ["FeelingWell", "TakesMedication", "TravelledAbroad", "RecentProcedure"].every(radio);
  let state = "idle";
  if (blockers.length) state = "blocked"; else if (answered) state = flags.length ? "review" : "ok";
  return { state, blockers, flags, answered };
}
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
  renderSteps();
  return e;
}

/* ---------- submit ---------- */
function fail(msg, el) {
  const box = $("formError"); box.textContent = msg; box.hidden = false;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  el?.focus?.({ preventScroll: true });
}
/* The red button: "Continue" in steps 1 to 4, "Send" in the last one */
form.addEventListener("submit", ev => {
  $("formError").hidden = true;
  const last = step;
  for (let n = 0; n <= last; n++) {   // earlier steps are checked again, in case something changed
    const problem = stepProblem(n);
    if (!problem) continue;
    ev.preventDefault();              // = do not send the form
    if (n !== step) goTo(n);
    return fail(...problem);
  }
  if (step < 4) { ev.preventDefault(); return goTo(step + 1); }
  if (sending) return ev.preventDefault();
  sending = true;                     // everything is fine: the browser sends the form now
  $("submitBtn").textContent = "Sending…";
});

/* ---------- events ---------- */
$("placeList").addEventListener("change", () => { $("formError").hidden = true; markPlace(); renderTimes(); renderEligibility(); });
/* week strip: pick a day / change week; time buttons: pick a time */
$("apCal").addEventListener("click", e => {
  const week = e.target.closest("[data-week]");
  if (week) {
    const { min } = dateRange(), next = addDays(weekStart, Number(week.dataset.week));
    weekStart = next < min ? min : next; renderCalendar();
    ($("apCal").querySelector(`[data-week="${week.dataset.week}"]:not(:disabled)`) || $("apCal").querySelector("[data-week]:not(:disabled)"))?.focus();
    return;
  }
  const day = e.target.closest("[data-day]");
  if (day) { $("apDate").value = day.dataset.day; $("formError").hidden = true; renderCalendar(); updateDateHint(); renderEligibility(); $("apCal").querySelector(".sel")?.focus(); }
});
$("apSlots").addEventListener("click", e => {
  const b = e.target.closest("[data-time]"); if (!b) return;
  $("apTime").value = b.dataset.time; $("formError").hidden = true; renderTimes(); renderEligibility(); $("apSlots").querySelector(".sel")?.focus();
});
/* "Change" buttons, the list of steps, Back, and "Book another donation" */
form.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) goTo(Number(b.dataset.go)); });
$("backBtn").addEventListener("click", () => goTo(step - 1));
form.addEventListener("input", e => {
  $("formError").hidden = true; renderEligibility();
});
form.addEventListener("change", e => {
  // "Yes" to medication or travel opens one more box
  const follow = e.target.type === "radio" && e.target.closest(".bk-q")?.querySelector(".bk-follow");
  if (follow) {
    follow.hidden = e.target.value !== "true";
    if (follow.hidden) follow.value = ""; else follow.focus();
  }
  renderEligibility();
});

/* ---------- start ---------- */
const serverError = $("formError").textContent;   // the server found a problem (written in the page)
resetWeek();
markPlace();
refreshPicks();
goTo(Number(form.dataset.start), false);
if (serverError) fail(serverError);

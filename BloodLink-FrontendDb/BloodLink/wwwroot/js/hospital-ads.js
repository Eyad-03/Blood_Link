/* =====================================================================
   BloodLink — "Ad details": the live preview and the order summary
   The form is sent to HospitalAdsController.Create. This file only shows
   how the ad looks while the user is writing.
   ===================================================================== */
(function () {
  const form = document.getElementById("adForm");
  const field = (name) => form.elements["NewAd." + name].value;
  const byId = (id) => document.getElementById(id);

  // Writes a text in the page. Empty text → hides the element (the badge, the plan).
  const write = (id, text) => {
    byId(id).textContent = text;
    byId(id).hidden = !text;
  };

  // "2026-12-28" → "28 Dec 2026"    (12:00, so the time zone does not change the day)
  const showDate = (date, options) => new Date(date + "T12:00:00").toLocaleDateString("en-GB", options);
  const FULL_DATE = { day: "2-digit", month: "short", year: "numeric" };
  // "14:30" → "2:30 PM"
  const showTime = (time) => new Date("2026-01-01T" + time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  // The colour of the card for every ad type
  const COLORS = {
    "Free consultation day": "#13895f", "Health screening": "#3a72c9", "Discounted service": "#bd7c12",
    "Awareness campaign": "#7a4cc2", "Blood donation drive": "#d41d3d", "New service / clinic": "#0f7f8f"
  };

  function update() {
    const plan = document.querySelector('[name="NewAd.Plan"]:checked');

    // ---------- 1. The card ----------
    const day = field("EventDate");
    write("cardDay", day ? showDate(day, { day: "numeric" }) : "--");
    write("cardMonth", day ? showDate(day, { month: "short" }).toUpperCase() : "DATE");
    write("cardWeekday", day ? showDate(day, { weekday: "short" }) : "");
    write("cardType", field("Category") || "Ad type");
    write("cardPlan", plan.value === "Basic" ? "" : "★ " + plan.value);
    write("cardBadge", field("Badge"));
    write("cardTitle", field("Title") || "Your ad title");
    write("cardDepartment", field("Department") || "Department");
    write("cardDescription", field("Description") || "A short description of the event appears here.");
    write("cardTime", [field("StartTime"), field("EndTime")].filter(Boolean).map(showTime).join(" – ") || "Time");
    write("cardLocation", field("Location") || "Location");
    byId("cardBooking").hidden = !byId("NewAd_Booking").checked;

    const card = document.querySelector("#adPreview .ad-card");
    card.style.setProperty("--accent", COLORS[field("Category")] || "#d41d3d");
    card.classList.toggle("plan-featured", plan.value !== "Basic");

    // ---------- 2. The order summary ----------
    const start = field("StartDate") || new Date().toLocaleDateString("en-CA");   // en-CA writes 2026-12-28
    const end = new Date(start + "T12:00:00");
    end.setDate(end.getDate() + Number(plan.dataset.days) - 1);
    byId("summaryPlan").textContent = `${plan.value} plan · ${plan.dataset.days} days`;
    byId("summaryRun").textContent = `Live ${showDate(start, FULL_DATE)} → ${end.toLocaleDateString("en-GB", FULL_DATE)}`;
    byId("summaryFee").textContent = plan.dataset.fee;
    byId("summaryVat").textContent = plan.dataset.vat;
    byId("summaryTotal").textContent = plan.dataset.total;
    byId("adDescCount").textContent = field("Description").length;
  }

  // The plans are above the form, so listen to the whole section.
  byId("ads").addEventListener("input", update);
  update();
})();

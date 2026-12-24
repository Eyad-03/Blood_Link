/* =====================================================================
   BloodLink — "Ad details": the live preview and the order summary
   The form is sent to HospitalAdsController.Create. This file only shows
   how the ad looks while the user is writing (the card is in ads-data.js).
   ===================================================================== */
(function () {
  const form = document.getElementById("adForm");
  const field = (name) => form.elements["NewAd." + name];
  const byId = (id) => document.getElementById(id);

  function update() {
    const plan = document.querySelector('[name="NewAd.Plan"]:checked');
    const start = field("StartDate").value || BloodLinkAds.today();
    const end = BloodLinkAds.addDays(start, plan.dataset.days - 1);

    byId("adPreview").innerHTML = BloodLinkAds.cardHTML({
      title: field("Title").value, department: field("Department").value, category: field("Category").value,
      badge: field("Badge").value, eventDate: field("EventDate").value, startTime: field("StartTime").value, endTime: field("EndTime").value,
      location: field("Location").value, description: field("Description").value, booking: byId("NewAd_Booking").checked,
      plan: plan.value.toLowerCase(), hospital: form.dataset.hospital
    }, { preview: true });

    byId("summaryPlan").textContent = `${plan.value} plan · ${plan.dataset.days} days`;
    byId("summaryRun").textContent = `Live ${BloodLinkAds.formatDate(start)} → ${BloodLinkAds.formatDate(end)}`;
    byId("summaryFee").textContent = plan.dataset.fee;
    byId("summaryVat").textContent = plan.dataset.vat;
    byId("summaryTotal").textContent = plan.dataset.total;
    byId("adDescCount").textContent = field("Description").value.length;
  }

  // The plans are above the form, so listen to the whole section.
  byId("ads").addEventListener("input", update);
  update();
})();

/* =====================================================================
   BloodLink — the two charts of the hospital Overview (Chart.js)
   The numbers are real: HospitalController → Index counts them.
     1. the lines: the view writes them in data-chart  { Labels: ["Jul", ...], Records: [8, ...], Verified: [6, ...] }
     2. the ring:  the view writes the stock in data-units  { "O+": 52, ... }
   ===================================================================== */
(function () {
  if (typeof Chart === "undefined") {   // the library did not load (no internet)
    document.querySelectorAll(".chart-wrap").forEach((box) => { box.innerHTML = '<p class="empty-state">Charts could not load. Check your internet connection.</p>'; });
    return;
  }
  Chart.defaults.font.family = '"DM Sans", sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = "#8b8c9e";
  Object.assign(Chart.defaults.plugins.tooltip, { backgroundColor: "rgba(27,28,40,.94)", padding: 12, cornerRadius: 10, boxPadding: 5, usePointStyle: true });

  // ---------- 1. Donation records ----------
  const canvas = document.getElementById("requestsChart");
  const chart = JSON.parse(canvas.dataset.chart);
  const redFill = canvas.getContext("2d").createLinearGradient(0, 0, 0, 260);   // red that fades to nothing
  redFill.addColorStop(0, "rgba(212,29,61,.28)");
  redFill.addColorStop(1, "rgba(212,29,61,0)");
  const line = { tension: 0.42, cubicInterpolationMode: "monotone", pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: "#fff", pointBorderWidth: 2.5, borderWidth: 3 };

  new Chart(canvas, {
    type: "line",
    data: {
      labels: chart.Labels.map(tr),   // tr() = Arabic names when the site is in Arabic (language.js)
      datasets: [
        { ...line, label: tr("Donation records"), data: chart.Records, borderColor: "#d41d3d", backgroundColor: redFill, fill: true },
        { ...line, label: tr("Verified"), data: chart.Verified, borderColor: "#38b484", borderDash: [6, 5], order: -1 }   // -1 = above the red line
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: "#f1eef2" }, border: { display: false }, ticks: { maxTicksLimit: 5, precision: 0 } } }
    }
  });

  // ---------- 2. The stock ring ----------
  const ring = document.getElementById("inventoryChart");
  const units = JSON.parse(ring.dataset.units);   // { "O+": 52, "O-": 5, ... }
  new Chart(ring, {
    type: "doughnut",
    data: {
      labels: Object.keys(units),
      datasets: [{
        data: Object.values(units), backgroundColor: ["#c91835", "#e55a70", "#e69a4b", "#edc26b", "#348f77", "#69b89f", "#547ec5", "#94addc"],
        borderColor: "#fff", borderWidth: 3, borderRadius: 6, hoverOffset: 10, spacing: 2
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "74%",
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (item) => `${item.label}: ${item.raw} units` } } }
    }
  });
})();

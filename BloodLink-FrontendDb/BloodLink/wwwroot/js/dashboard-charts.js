/* =====================================================================
   BloodLink — the two charts of the admin and conference Overview (Chart.js)
   The numbers are real: the view writes them in data-chart.
     #activityChart  { Months: ["Jul", ...], Lines: [{ Name, Color, Values: [3, 5, ...] }] }
     #bookingChart   [{ Name: "Paid", Color: "#3a72c9", Count: 4 }, ...]
   ===================================================================== */
(function () {
  if (typeof Chart === "undefined") {   // the library did not load (no internet)
    document.querySelectorAll(".chart-wrap").forEach((box) => { box.innerHTML = '<p class="hint">Charts could not load. Check your internet connection.</p>'; });
    return;
  }
  Chart.defaults.font.family = '"DM Sans", sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = "#8b8c9e";
  Object.assign(Chart.defaults.plugins.tooltip, { backgroundColor: "rgba(27,28,40,.94)", padding: 12, cornerRadius: 10, boxPadding: 5, usePointStyle: true });

  // ---------- 1. The lines: the last 6 months ----------
  const lines = document.getElementById("activityChart");
  const activity = JSON.parse(lines.dataset.chart);
  new Chart(lines, {
    type: "line",
    data: {
      labels: activity.Months.map(tr),   // tr() = Arabic names when the site is in Arabic (language.js)
      datasets: activity.Lines.map((line) => ({
        label: tr(line.Name), data: line.Values, borderColor: line.Color,
        tension: 0.42, cubicInterpolationMode: "monotone", pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: "#fff", pointBorderWidth: 2.5, borderWidth: 3
      }))
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, border: { display: false } }, y: { beginAtZero: true, grid: { color: "#f1eef2" }, border: { display: false }, ticks: { maxTicksLimit: 5, precision: 0 } } }
    }
  });

  // ---------- 2. The ring: bookings by status ----------
  const ring = document.getElementById("bookingChart");
  const slices = JSON.parse(ring.dataset.chart);
  new Chart(ring, {
    type: "doughnut",
    data: {
      labels: slices.map((s) => tr(s.Name)),
      datasets: [{
        data: slices.map((s) => s.Count), backgroundColor: slices.map((s) => s.Color),
        borderColor: "#fff", borderWidth: 3, borderRadius: 6, spacing: 2, hoverOffset: 10
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: "74%", plugins: { legend: { display: false } } }
  });
})();

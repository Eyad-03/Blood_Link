/* =====================================================================
   BloodLink — the two charts of the hospital Overview (Chart.js)
     1. "Donation activity" uses example numbers for now
     2. the ring shows the real stock: the view writes it in data-units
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

  // ---------- 1. Donation activity ----------
  // The value of the list (#chartRange) → the example numbers
  const EXAMPLES = {
    6: { labels: ["May", "Jun", "Jul", "Aug", "Sep", "Oct"], records: [82, 98, 90, 125, 112, 136], verified: [68, 80, 74, 102, 91, 84] },
    7: { labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], records: [18, 22, 16, 27, 24, 19, 30], verified: [12, 18, 12, 20, 17, 15, 22] },
    12: {
      labels: ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"],
      records: [70, 78, 85, 76, 91, 101, 82, 98, 90, 125, 112, 136], verified: [55, 61, 68, 63, 71, 78, 68, 80, 74, 102, 91, 84]
    }
  };
  const canvas = document.getElementById("requestsChart");
  const redFill = canvas.getContext("2d").createLinearGradient(0, 0, 0, 260);   // red that fades to nothing
  redFill.addColorStop(0, "rgba(212,29,61,.28)");
  redFill.addColorStop(1, "rgba(212,29,61,0)");
  const line = { tension: 0.42, pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: "#fff", pointBorderWidth: 2.5, borderWidth: 3 };

  const activity = new Chart(canvas, {
    type: "line",
    data: {
      labels: EXAMPLES[6].labels,
      datasets: [
        { ...line, label: "Donation records", data: EXAMPLES[6].records, borderColor: "#d41d3d", backgroundColor: redFill, fill: true },
        { ...line, label: "Verified transfers", data: EXAMPLES[6].verified, borderColor: "#38b484", borderDash: [6, 5] }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: "#f1eef2" }, border: { display: false }, ticks: { maxTicksLimit: 5 } } }
    }
  });

  document.getElementById("chartRange").addEventListener("change", (e) => {
    const example = EXAMPLES[e.target.value] || EXAMPLES[6];
    activity.data.labels = example.labels;
    activity.data.datasets[0].data = example.records;
    activity.data.datasets[1].data = example.verified;
    activity.update();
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

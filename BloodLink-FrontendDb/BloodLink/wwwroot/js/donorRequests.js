/* =====================================================================
   BloodLink — Requests for me (/Donor/Requests)
   The page is made by the server (DonorController → Requests).
   Here is only what must move without loading the page: the radar,
   and closing the details panel with the Esc key.
   ===================================================================== */
const radar = document.getElementById("radarPop");
const area = document.getElementById("radarArea");

/* ---------- Open and close ---------- */
document.querySelectorAll("[data-near]").forEach(button => button.addEventListener("click", () => {
    radar.showModal();
    document.getElementById("radarTitle").focus();
}));
radar.addEventListener("click", e => {
    if (e.target === radar || e.target.closest("#radarClose")) return radar.close();   // the dark background or ×
    const button = e.target.closest("[data-pick]");
    if (!button) return;
    choose(button.dataset.pick);
    radar.querySelector(".rd-row.on").scrollIntoView({ block: "nearest", behavior: "smooth" });
});
document.addEventListener("keydown", e => {
    const close = document.getElementById("closeDetails"), chat = document.querySelector(".chat-backdrop");
    if (e.key === "Escape" && close && !(chat && !chat.hidden)) close.click();
});

/* ---------- Choose a request: its drop gets bigger and its buttons appear ---------- */
function choose(id) {
    area.querySelectorAll(".rd-pin").forEach(pin => pin.classList.toggle("on", pin.dataset.pick === id));
    radar.querySelectorAll(".rd-row").forEach(row => {
        const on = row.dataset.row === id;
        row.classList.toggle("on", on);
        row.querySelector(".rd-name").setAttribute("aria-expanded", String(on));
        row.querySelector(".rd-acts").hidden = !on;
    });
}

/* ---------- The place of every drop ---------- */
// km → distance from the centre, in % of the radar. The circles are 5 km (18%), 20 km (31.7%) and 60 km (46.7%).
function radius(km) {
    if (km <= 5) return 14.5 + km / 5 * 3.5;
    if (km <= 20) return 18 + (km - 5) / 15 * 13.7;
    return 31.7 + Math.min((km - 20) / 40, 1) * 12.5;      // more than 60 km stays on the edge
}
// Try 24 directions for every drop and take the one that is farthest from the other drops.
const places = [];
area.querySelectorAll(".rd-pin").forEach(pin => {
    let best = null;
    for (let i = 0; i < 24; i++) {
        const degree = (165 + i * 15) % 360;
        if (degree > 250 && degree < 290) continue;        // the "5 km" labels are at the top
        const angle = degree * Math.PI / 180, r = radius(Number(pin.dataset.km));
        const x = 50 + Math.cos(angle) * r, y = 50 + Math.sin(angle) * r;
        const space = Math.min(999, ...places.map(p => Math.hypot(p.x - x, p.y - y)));
        if (!best || space > best.space + 0.01) best = { x, y, space };
    }
    places.push(best);
    pin.style.left = best.x.toFixed(1) + "%";
    pin.style.top = best.y.toFixed(1) + "%";
    pin.classList.toggle("up", best.y > 78);               // near the bottom: the name goes above the drop
});

// The nearest request is chosen when the radar opens.
const firstRow = radar.querySelector(".rd-row");
if (firstRow) choose(firstRow.dataset.row);

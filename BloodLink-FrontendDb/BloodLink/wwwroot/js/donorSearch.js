/* ==========================================
   BloodLink - Find Donors (/Donor/Search)
   Left: the list of donors. Right: a Leaflet map (OpenStreetMap, no API key).
   Animation on the map: waves around you, and drops of blood that travel from the donors to you.
========================================== */

/* Donors come from the backend: GET /api/donors (Controllers/DonorsController.cs) */
let donors = [];
let hospitals = [];   // verified hospitals / centers for the request window — GET /api/facilities

async function loadDonors() {
    try {
        donors = await Api.get("/api/donors");
    } catch (err) {
        donors = [];
        showToast("Could not load donors: " + err.message, "info");
    }
}

async function loadHospitals() {
    try { hospitals = await Api.get("/api/facilities"); } catch { hospitals = []; }
}

/* Red-cell compatibility: patient type -> donor types that can give to them */
const COMPATIBLE_DONORS = {
    "O-": ["O-"],
    "O+": ["O+", "O-"],
    "A-": ["A-", "O-"],
    "A+": ["A+", "A-", "O+", "O-"],
    "B-": ["B-", "O-"],
    "B+": ["B+", "B-", "O+", "O-"],
    "AB-": ["AB-", "A-", "B-", "O-"],
    "AB+": ["AB+", "AB-", "A+", "A-", "B+", "B-", "O+", "O-"]
};

const $ = id => document.getElementById(id);
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DROP = '<svg viewBox="0 0 200 256" aria-hidden="true"><path d="M100 6C76 52 18 108 18 164a82 82 0 0 0 164 0C182 108 124 52 100 6Z"/></svg>';
const PAGE_SIZE = 5;               // donors per page in the list

let filters = { type: "", city: "", available: false, compatible: true };
let results = [];                  // donors that match the filters, in the order of the list
let selectedId = null;             // the donor that is open on the map
let page = 1;

/* Safely escape text before adding it to HTML */
function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

/* ==========================================
   MY LOCATION
   - Asks for the browser location when the page opens
   - Recalculates every distance from the real position (in the browser)
   - Falls back to the profile city (server distances) when location is off
   Your location never leaves the browser.
========================================== */

const RADIUS_OPTIONS = [2, 5, 10, 0];          // km, 0 = all donors
const LOCATION_CHOICE_KEY = "bloodlinkLocationChoice";

let userLocation = null;                       // { lat, lng, accuracy } when GPS is on
let locationMode = "city";                     // "gps" | "city"
let radiusKm = 0;
let locationDecided = false;                   // stays false until GPS / city is chosen
let profileCity = "";
let cityPoint = [32.5556, 35.85];              // centre of the profile city (Irbid until the profile is loaded)

/* Great-circle distance in km */
function distanceKm(lat1, lng1, lat2, lng2) {
    const rad = deg => deg * Math.PI / 180;
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
}

/* Closest first, but donors with an exact location come before
   donors placed at their city centre (their distance is only a guess) */
function nearestOrder(list) {
    return [...list].sort((a, b) =>
        (a.approximate ? 1 : 0) - (b.approximate ? 1 : 0) || a.distance - b.distance);
}

function readChoice() {
    try { return localStorage.getItem(LOCATION_CHOICE_KEY) || ""; } catch { return ""; }
}

function saveChoice(value) {
    try { localStorage.setItem(LOCATION_CHOICE_KEY, value); } catch { /* private mode */ }
}

/* GPS → distances from the user; city → the distances the server sent */
function applyDistances() {
    donors.forEach(donor => {
        if (donor.serverDistance === undefined) donor.serverDistance = donor.distance;
        donor.distance = userLocation
            ? distanceKm(userLocation.lat, userLocation.lng, donor.lat, donor.lng)
            : donor.serverDistance;
    });
}

/* Pick the smallest radius that still shows at least 3 matching donors */
function autoRadius() {
    if (locationMode !== "gps") return 0;
    return RADIUS_OPTIONS.find(km => km === 0 || donors.filter(d => matches(d) && d.distance <= km).length >= 3);
}

function cityName() { return profileCity || "Irbid"; }

function updateLocationUI() {
    if (!locationDecided) return;
    const gps = locationMode === "gps";
    $("locCityName").textContent = $("locPromptCity").textContent = cityName();
    $("locFallback").hidden = gps || !$("locPrompt").hidden || !$("locHelp").hidden;
    $("radiusBar").hidden = !gps;
    $("radiusBar").querySelectorAll("button").forEach(button => {
        const on = Number(button.dataset.radius) === radiusKm;
        button.classList.toggle("on", on);
        button.setAttribute("aria-pressed", String(on));
    });
}

function showLocationPrompt(show) {
    locationDecided = true;
    $("locPrompt").hidden = !show;
    updateLocationUI();
}

function useCityLocation(remember) {
    userLocation = null;
    locationMode = "city";
    radiusKm = 0;
    if (remember) saveChoice("city");
    showLocationPrompt(false);
    applyDistances();
    drawOrigin();
    showResults();
}

/* Location BLOCKED in the browser.
   After someone presses "Block" once, the browser never asks again — the site can't change that.
   So instead of a toast, we show a card that explains how to allow it in the browser (#locHelp). */
function showLocationHelp(show) {
    $("locHelp").hidden = !show;
    updateLocationUI();
}

// Is location blocked right now? ("granted" | "denied" | "prompt")
async function locationPermission() {
    try {
        if (navigator.permissions && navigator.permissions.query) {
            return (await navigator.permissions.query({ name: "geolocation" })).state;
        }
    } catch { /* old browsers */ }
    return "prompt";
}

// When the user allows location in the browser settings, the map updates by itself (no reload needed).
async function watchLocationPermission() {
    try {
        if (!navigator.permissions || !navigator.permissions.query) return;
        const status = await navigator.permissions.query({ name: "geolocation" });
        status.onchange = () => {
            if (status.state === "granted") { showLocationHelp(false); requestLocation(); }
        };
    } catch { /* not supported */ }
}

async function requestLocation() {
    if (!navigator.geolocation) {
        showToast("Location is not supported by this browser.", "info");
        useCityLocation(false);
        return;
    }

    // Already blocked → the browser won't show its question, so explain how to unblock it.
    if (await locationPermission() === "denied") {
        showLocationPrompt(false);
        showLocationHelp(true);
        return;
    }

    showLocationPrompt(false);
    showLocationHelp(false);
    setMapStatus("Finding your location…");

    navigator.geolocation.getCurrentPosition(
        position => {
            const { latitude, longitude, accuracy } = position.coords;
            userLocation = { lat: latitude, lng: longitude, accuracy };
            locationMode = "gps";
            saveChoice("gps");
            setMapStatus("");

            applyDistances();
            radiusKm = autoRadius();
            drawOrigin();
            showResults();
        },
        error => {
            setMapStatus("");
            useCityLocation(false);
            // 1 = blocked by the browser, 2 = the computer can't find the location (e.g. Windows location is off)
            if (error && (error.code === 1 || error.code === 2)) showLocationHelp(true);
            else showToast("Could not get your location in time. Showing donors near your city instead.", "info");
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
}

/* Decide what to do when the page opens */
async function initLocationFlow() {
    if (Api.isLoggedIn && Api.isLoggedIn()) {
        try {
            const profile = await Api.get("/api/profile");
            profileCity = profile.location || "";
            if (profile.cityLat) cityPoint = [profile.cityLat, profile.cityLng];
        } catch { profileCity = ""; }
    }

    const permission = await locationPermission();
    watchLocationPermission();

    if (!navigator.geolocation || permission === "denied" || readChoice() === "city" && permission !== "granted") useCityLocation(false);
    else if (permission === "granted") requestLocation();
    else { drawOrigin(); drawFlow(); showLocationPrompt(true); }
}

$("locUseGps").addEventListener("click", requestLocation);
$("locUseCity").addEventListener("click", () => useCityLocation(true));
$("locTurnOn").addEventListener("click", requestLocation);
$("locHelpRetry").addEventListener("click", requestLocation);
$("locHelpCity").addEventListener("click", () => showLocationHelp(false));
$("radiusBar").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    radiusKm = Number(button.dataset.radius);
    showResults();
});

/* ==========================================
   THE MAP
========================================== */

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';
const ESRI_ATTR = 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors';

let donorMap = null;
let markerLayer = null;                        // groups close pins into one bubble
let markerById = new Map();                    // donor id → Leaflet marker
let originMarker = null;                       // "You", or a dot on my city
let flowBox = null;                            // the lines and the travelling drops

function setMapStatus(message) {
    $("mapStatus").hidden = !message;
    $("mapStatus").textContent = message || "";
}

function originPoint() { return userLocation ? [userLocation.lat, userLocation.lng] : cityPoint; }

function initDonorMap() {
    if (typeof L === "undefined") { setMapStatus("The map did not load. Check your internet connection."); return; }

    donorMap = L.map("donorMap", { scrollWheelZoom: false, zoomControl: false, zoomSnap: 0.5, minZoom: 6 }).setView(cityPoint, 11);
    donorMap.attributionControl.setPrefix(false);

    /* OpenStreetMap (no API key). If its tiles fail 4 times, use Esri World Street Map. The pink colour comes from the CSS. */
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM_ATTR, crossOrigin: true });
    const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: ESRI_ATTR, crossOrigin: true });
    let errors = 0;
    osm.on("tileerror", () => { if (++errors === 4) { donorMap.removeLayer(osm); esri.addTo(donorMap); } });
    esri.on("tileerror", () => setMapStatus("Map tiles could not load. Check your internet connection."));
    [osm, esri].forEach(layer => layer.on("tileload", () => setMapStatus("")));
    osm.addTo(donorMap);
    setMapStatus("");

    /* + and − buttons, and "find me" under them */
    L.control.zoom({ position: "topright" }).addTo(donorMap);
    const locate = L.control({ position: "topright" });
    locate.onAdd = () => {
        const button = L.DomUtil.create("button", "fd-locate");
        button.type = "button";
        button.setAttribute("aria-label", "Use my current location");
        button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
        L.DomEvent.disableClickPropagation(button);
        L.DomEvent.on(button, "click", requestLocation);
        return button;
    };
    locate.addTo(donorMap);

    /* Two extra layers under the pins: the lines, then the waves around me */
    flowBox = donorMap.createPane("flow");
    flowBox.style.zIndex = 450;
    donorMap.createPane("origin").style.zIndex = 590;

    markerLayer = typeof L.markerClusterGroup === "function"
        ? L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 40, spiderfyDistanceMultiplier: 1.8, iconCreateFunction: buildClusterIcon })
        : L.layerGroup();
    markerLayer.addTo(donorMap);

    /* The lines are drawn in pixels, so draw them again whenever the map stops moving or zooming. */
    donorMap.on("zoomstart", () => { flowBox.innerHTML = ""; });
    donorMap.on("moveend zoomend", drawFlow);
    markerLayer.on("animationend spiderfied unspiderfied", drawFlow);
    window.addEventListener("resize", () => donorMap.invalidateSize());
}

/* Waves around my position */
function drawOrigin() {
    if (!donorMap) return;
    if (originMarker) donorMap.removeLayer(originMarker);
    originMarker = L.marker(originPoint(), {
        pane: "origin", interactive: false, keyboard: false,
        icon: L.divIcon({
            className: "fd-origin" + (userLocation ? "" : " city"),
            html: `<i></i><i></i><i></i><b>${userLocation ? "You" : ""}</b>`,
            iconSize: [0, 0]
        })
    }).addTo(donorMap);
}

/* A curved line from each available donor to me, with a drop of blood travelling on it (the movement is in the CSS). */
function drawFlow() {
    if (!donorMap || !locationDecided) return;
    const to = donorMap.latLngToLayerPoint(originPoint()), view = donorMap.getBounds().pad(0.2);
    const seen = new Set(), paths = [];

    for (const donor of [...results].sort((a, b) => a.distance - b.distance)) {
        if (paths.length === 8) break;                                   // more lines would be too busy
        const marker = markerById.get(donor.id);
        if (!donor.available || !marker) continue;
        const pin = markerLayer.getVisibleParent && markerLayer.getVisibleParent(marker) || marker;   // the pin itself, or the group it is in
        if (seen.has(pin) || !view.contains(pin.getLatLng())) continue;
        seen.add(pin);
        const from = donorMap.latLngToLayerPoint(pin.getLatLng()), length = from.distanceTo(to);
        if (length < 45) continue;                                       // too close for a line
        const lift = Math.min(70, length * 0.25);
        paths.push(`M${from.x} ${from.y}Q${(from.x + to.x) / 2} ${(from.y + to.y) / 2 - lift} ${to.x} ${to.y}`);
    }

    flowBox.innerHTML = `<svg width="1" height="1">${paths.map((d, i) =>
        `<path d="${d}"/><path class="run" pathLength="100" style="animation-delay:${-i * 0.7}s" d="${d}"/>`).join("")}</svg>` +
        paths.map((d, i) => `<i style="offset-path:path('${d}');animation-delay:${-i * 0.7}s"></i>`).join("");
}

/* Show me and the donors of the current list page (a donor in a far city would zoom the map out too much, so skip those over 25 km). */
function fitToResults() {
    if (!donorMap || !locationDecided) return;
    const near = pageRows().filter(d => d.distance <= 25);
    fitPoints([originPoint(), ...(near.length ? near : pageRows()).map(d => [d.lat, d.lng])]);
}

/* The list and the donor card cover a part of the map, so leave room for them. */
function fitPoints(points) {
    const { x: width, y: height } = donorMap.getSize();
    const phone = width < 640, list = $("mapSection").classList.contains("big") && !phone ? 370 : 0;
    donorMap.fitBounds(points, {
        paddingTopLeft: [list + (phone ? 55 : 60), Math.min(150, height * 0.3)],
        paddingBottomRight: [phone ? 60 : 90, phone ? 215 : 60],
        maxZoom: 15, animate: !REDUCED_MOTION
    });
}

/* The pin of a donor. Only the donors on the current page of the list show their name. */
function buildPinIcon(donor) {
    const on = donor.id === selectedId, label = on || pageRows().includes(donor);
    return L.divIcon({
        className: "fd-pin" + (on ? " on" : "") + (donor.available ? "" : " off"),
        html: `<i></i><span class="fd-drop" style="animation-delay:${-(donor.id % 6) * 0.6}s">${DROP}<b>${escapeHTML(donor.type)}</b></span>` +
            (label ? `<span class="fd-tag">${escapeHTML(donor.name.split(" ")[0])}, ${kmText(donor)}</span>` : ""),
        iconSize: [48, 61],
        iconAnchor: [24, 61]
    });
}

function buildClusterIcon(cluster) {
    const markers = cluster.getAllChildMarkers();
    const away = markers.every(m => !m.options.available), on = markers.some(m => m.options.donorId === selectedId);
    return L.divIcon({
        className: "fd-cluster" + (away ? " off" : "") + (on ? " on" : ""),
        html: `<b>${markers.length}</b><small>donors</small>`,
        iconSize: [58, 58]
    });
}

/* Put a pin on the map for every result */
function drawPins() {
    if (!donorMap) return;
    markerLayer.clearLayers();
    markerById.clear();
    results.forEach(donor => {
        const marker = L.marker([donor.lat, donor.lng], {
            icon: buildPinIcon(donor), donorId: donor.id, available: donor.available,
            riseOnHover: true, title: `${donor.name}, ${donor.type}`, alt: `${donor.name}, ${donor.type}`
        });
        marker.on("click", () => selectDonor(donor.id));
        markerById.set(donor.id, marker);
    });
    if (markerLayer.addLayers) markerLayer.addLayers([...markerById.values()]);
    else markerById.forEach(marker => marker.addTo(markerLayer));
}

/* The selection or the page changed: update the look of the pins without moving the map */
function refreshPins() {
    results.forEach(donor => {
        const marker = markerById.get(donor.id), icon = buildPinIcon(donor);
        if (marker && (icon.options.html !== marker.options.icon.options.html || icon.options.className !== marker.options.icon.options.className)) marker.setIcon(icon);
    });
    if (markerLayer && markerLayer.refreshClusters) markerLayer.refreshClusters();
}

/* ---------- Enlarge map ---------- */
function setBigMap(big) {
    const section = $("mapSection");
    section.classList.toggle("big", big);
    document.body.classList.toggle("map-open", big);
    // While the map is big, the rest of the page can't be clicked or reached with Tab.
    document.querySelectorAll(".topbar, .fd-hero, .fd-note, .fd-urgent, .fd footer").forEach(el => { el.inert = big; });
    $("mapSize").querySelector("span").textContent = big ? "Make it smaller" : "Enlarge map";
    $("mapSize").querySelector("path").setAttribute("d", big ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5");
    if (!donorMap) return;
    donorMap.scrollWheelZoom[big ? "enable" : "disable"]();   // on the normal page the wheel scrolls the page
    donorMap.invalidateSize({ animate: false });
    fitToResults();
}
$("mapSize").addEventListener("click", () => setBigMap(!$("mapSection").classList.contains("big")));
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $("mapSection").classList.contains("big") && !$("donorModal")) { setBigMap(false); $("mapSize").focus(); }
});

/* ==========================================
   THE LIST
========================================== */

function matches(donor) {
    const types = !filters.type ? null : filters.compatible ? COMPATIBLE_DONORS[filters.type] : [filters.type];
    const city = filters.city.trim().toLowerCase();
    return (!types || types.includes(donor.type)) &&
        (!city || donor.city.toLowerCase().includes(city) || donor.area.toLowerCase().includes(city)) &&
        (!filters.available || donor.available);
}

function pageRows() { return results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE); }
function kmText(donor) { return `${donor.approximate ? "≈ " : ""}${donor.distance.toFixed(1)} km`; }   // ≈ = only the city is known

/* Something changed (filters, sort, radius, location): build the results again and draw everything */
function showResults() {
    const inRadius = donor => !radiusKm || donor.distance <= radiusKm;
    results = donors.filter(d => matches(d) && inRadius(d));
    results = $("sortBy").value === "name" ? results.sort((a, b) => a.name.localeCompare(b.name)) : nearestOrder(results);
    page = 1;
    selectedId = results.length ? results[0].id : null;

    const n = results.length;
    $("resultTitle").textContent = filters.type
        ? `${n} donor${n === 1 ? " matches" : "s match"} ${filters.type}`
        : `${n} donor${n === 1 ? "" : "s"}${locationMode === "gps" ? " near you" : ""}`;
    $("typePills").querySelectorAll("button").forEach(b => {
        b.classList.toggle("on", b.dataset.type === filters.type);
        b.setAttribute("aria-pressed", String(b.dataset.type === filters.type));
    });

    $("emptyState").hidden = n > 0;
    $("emptyText").textContent = radiusKm ? `No one within ${radiusKm} km. Try a bigger distance.` : "Try another blood type or city.";

    updateLocationUI();
    renderList();
    renderPreview();
    drawPins();
    fitToResults();
    drawFlow();
}

function renderList() {
    $("donorGrid").innerHTML = pageRows().map(donor => `
      <button type="button" class="fd-card${donor.id === selectedId ? " on" : ""}${donor.available ? "" : " off"}" data-id="${donor.id}" aria-pressed="${donor.id === selectedId}">
        <span class="fd-drop">${DROP}<b>${escapeHTML(donor.type)}</b></span>
        <span class="fd-who"><strong>${escapeHTML(donor.name)}</strong><small>${escapeHTML([donor.area, donor.city].filter(Boolean).join(", "))}</small>
          <em>${donor.available ? "Available now" : "Not available"}</em></span>
        <span class="fd-km">${donor.approximate ? "≈ " : ""}${donor.distance.toFixed(1)}<small> km</small></span>
      </button>`).join("");

    const pages = Math.ceil(results.length / PAGE_SIZE);
    $("pager").hidden = pages < 2;
    $("pager").innerHTML = `<button type="button" data-step="-1" aria-label="Previous page"${page === 1 ? " disabled" : ""}>‹</button><span>${page} of ${pages}</span><button type="button" data-step="1" aria-label="Next page"${page === pages ? " disabled" : ""}>›</button>`;
}

/* The white card on the map */
function renderPreview() {
    const donor = results.find(d => d.id === selectedId);
    $("donorPreview").hidden = !donor;
    if (!donor) return;
    $("donorPreview").innerHTML = `<h3>${escapeHTML(donor.name)}, ${escapeHTML(donor.type)}</h3>
      <p>${kmText(donor)} from ${userLocation ? "you" : escapeHTML(cityName())}, ${donor.available ? "available now" : "not available"}</p>
      <button type="button" data-request>Send a request</button>`;
}

/* A donor was pressed in the list or on the map */
function selectDonor(id) {
    const index = results.findIndex(d => d.id === id), marker = markerById.get(id);
    if (index < 0) return;
    selectedId = id;
    page = Math.floor(index / PAGE_SIZE) + 1;          // open the page of the list this donor is on
    renderList();
    renderPreview();
    refreshPins();
    if (!marker) return;

    const hidden = markerLayer.getVisibleParent && markerLayer.getVisibleParent(marker) !== marker;
    if (hidden) markerLayer.zoomToShowLayer(marker, drawFlow);                                         // the pin is inside a group: open it
    else if (!donorMap.getBounds().pad(-0.1).contains(marker.getLatLng())) fitPoints([originPoint(), marker.getLatLng()]);
}

$("donorGrid").addEventListener("click", event => {
    const card = event.target.closest("[data-id]");
    if (!card) return;
    selectDonor(Number(card.dataset.id));
    document.querySelector(".fd-card.on").focus({ preventScroll: true });
});
$("pager").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    page += Number(button.dataset.step);
    selectDonor(pageRows()[0].id);
});
$("donorPreview").addEventListener("click", event => {
    if (event.target.closest("[data-request]")) showModal(donors.find(d => d.id === selectedId));
});

/* ---------- Search and filters ---------- */
function applyFilters() {
    filters.city = $("city").value;
    filters.compatible = $("compatToggle").checked;
    filters.available = $("availableToggle").checked;
    radiusKm = autoRadius();
    showResults();
}
$("typePills").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    filters.type = filters.type === button.dataset.type ? "" : button.dataset.type;   // press the same type again = all types
    applyFilters();
});
$("searchForm").addEventListener("submit", event => {
    event.preventDefault();
    applyFilters();
    $("mapSection").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("compatToggle").addEventListener("change", applyFilters);
$("availableToggle").addEventListener("change", applyFilters);
$("sortBy").addEventListener("change", showResults);
$("resetSearch").addEventListener("click", () => {
    $("searchForm").reset();
    $("compatToggle").checked = true;
    $("availableToggle").checked = false;
    $("sortBy").value = "nearby";
    filters.type = "";
    applyFilters();
});

/* ==========================================
   TOASTS
========================================== */

function showToast(message, kind = "info") {
    const stack = $("toastStack");
    if (!stack) return;

    const toast = document.createElement("div");
    toast.className = `toast ${kind}`;
    toast.setAttribute("role", "status");
    toast.innerHTML =
        `<span class="toast-icon">${kind === "success" ? "✓" : kind === "love" ? "♥" : "ⓘ"}</span>` +
        `<span>${escapeHTML(message)}</span><i class="toast-timer"></i>`;
    stack.appendChild(toast);

    setTimeout(() => {
        toast.classList.add("out");
        toast.addEventListener("animationend", () => toast.remove(), { once: true });
        if (REDUCED_MOTION) toast.remove();
    }, 3200);
}

/* ==========================================
   CONTACT / DONOR MODAL
========================================== */

function showModal(donor) {
    const oldModal = $("donorModal");
    if (oldModal) oldModal.remove();

    const lastFocus = document.activeElement;
    const modal = document.createElement("div");
    modal.id = "donorModal";
    modal.className = "modal-backdrop";

    modal.innerHTML = `
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head">
        <h3 id="modalTitle">Send a request</h3>
        <button class="modal-close" type="button" aria-label="Close dialog">×</button>
      </div>

      <div class="modal-person">
        <div class="modal-drop" aria-hidden="true">
          <svg viewBox="0 0 40 50">
            <defs><clipPath id="dropClip"><path d="M20 2C15 11 4 21 4 32a16 16 0 0 0 32 0C36 21 25 11 20 2Z"/></clipPath></defs>
            <path class="drop-outline" d="M20 2C15 11 4 21 4 32a16 16 0 0 0 32 0C36 21 25 11 20 2Z"/>
            <g clip-path="url(#dropClip)">
              <path class="drop-fill" d="M-20 30 Q-10 26 0 30 T20 30 T40 30 T60 30 V60 H-20 Z"/>
            </g>
          </svg>
          <b>${escapeHTML(donor.type)}</b>
        </div>
        <div>
          <strong>${escapeHTML(donor.name)}</strong>
          <small>${escapeHTML(donor.type)} blood type · ${escapeHTML(donor.area)}, ${escapeHTML(donor.city)}</small>
          <small class="modal-status ${donor.available ? "ok" : ""}">${donor.available ? "● Available (self-reported)" : donor.availableAgainOn ? `○ Resting after a donation · available again ${new Date(donor.availableAgainOn + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "○ Not currently available"}</small>
        </div>
      </div>

      <p>
        Send a request first. The donor's phone and email appear on your Requests page after they accept.
      </p>

      <fieldset class="priority-picker">
        <legend>How urgent is your request?</legend>
        <div class="priority-options">
          <label class="priority-option normal"><input type="radio" name="requestPriority" value="Normal" checked><span><b>Normal</b><small>Within a few days</small></span></label>
          <label class="priority-option high"><input type="radio" name="requestPriority" value="High"><span><b>High</b><small>Within 24 hours</small></span></label>
          <label class="priority-option urgent"><input type="radio" name="requestPriority" value="Urgent"><span><b>Urgent</b><small>Needed now</small></span></label>
        </div>
        <small class="priority-hint">Only you can set the priority. The donor will see it with your request.</small>
      </fieldset>

      <label class="request-hospital">
        <span>Hospital for the donation</span>
        <select id="requestHospital">
          <option value="">Choose a hospital</option>
          ${hospitals.map(h => `<option value="${h.id}">${escapeHTML(h.name)} · ${escapeHTML(h.city)}</option>`).join("")}
        </select>
      </label>

      <div class="modal-warning">Contact details are shared only after the donor accepts your request.</div>

      <button class="modal-action" type="button"><span>Send Request</span></button>
    </section>`;

    document.body.appendChild(modal);
    document.body.classList.add("modal-open");

    const onKey = event => {
        if (event.key === "Escape") close();
        if (event.key === "Tab") {
            const focusables = modal.querySelectorAll("button, input[name=requestPriority]:checked");
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    };

    const close = () => {
        modal.classList.add("closing");
        document.removeEventListener("keydown", onKey);
        document.body.classList.remove("modal-open");
        const done = () => { modal.remove(); if (lastFocus) lastFocus.focus(); };
        if (REDUCED_MOTION) done();
        else setTimeout(done, 220);
    };

    modal.querySelector(".modal-close").addEventListener("click", close);

    const action = modal.querySelector(".modal-action");
    action.addEventListener("click", async () => {
        if (action.classList.contains("sent")) return;
        // Only signed-in recipients ("Need blood" accounts) can send a request.
        const user = Api.getUser();
        if (!Api.isLoggedIn() || !user) { showToast("Please sign in to send a request.", "info"); setTimeout(() => Api.requireLogin(), 900); return; }
        if (user.role !== "Recipient") { showToast("Only \"Need blood\" accounts can send blood requests.", "info"); return; }
        const priority = modal.querySelector("input[name=requestPriority]:checked")?.value || "Normal";
        let request;
        const hospitalId = modal.querySelector("#requestHospital").value;
        if (!hospitalId) { showToast("Please choose the hospital where the donation will happen.", "info"); modal.querySelector("#requestHospital").focus(); return; }
        try { request = await saveBloodRequest(donor, priority, hospitalId); }
        catch (err) { showToast(err.message, "info"); return; }
        action.classList.add("sent");
        modal.querySelectorAll("input[name=requestPriority]").forEach(input => { input.disabled = true; });
        modal.querySelector("#requestHospital").disabled = true;
        action.querySelector("span").textContent = "Request sent ✓";
        burstHearts(action);
        showToast(`${priority} request #${request.id} sent to ${donor.name}`, "love");
        setTimeout(close, 1100);
    });

    modal.addEventListener("click", event => { if (event.target === modal) close(); });
    document.addEventListener("keydown", onKey);
    modal.querySelector(".modal-close").focus();
}

/* ==========================================
   SAVE REQUEST
   POST /api/requests (Controllers/Api/RequestsController.cs).
   The request then shows on /Recipient/Requests (sender) and /Donor/Requests (donor).
========================================== */

const PRIORITIES = ["Normal", "High", "Urgent"];

async function saveBloodRequest(donor, priority, hospitalId) {
    if (!PRIORITIES.includes(priority)) priority = "Normal";
    const neededType = filters.type || donor.type;
    return await Api.post("/api/requests", { donorId: donor.id, bloodType: neededType, priority, hospitalId: Number(hospitalId) });
}

/* Little hearts that float up from a button */
function burstHearts(origin) {
    if (REDUCED_MOTION) return;
    const rect = origin.getBoundingClientRect();
    for (let i = 0; i < 10; i++) {
        const heart = document.createElement("span");
        heart.className = "heart-fx";
        heart.textContent = "♥";
        heart.style.left = rect.left + rect.width / 2 + "px";
        heart.style.top = rect.top + rect.height / 2 + "px";
        heart.style.setProperty("--dx", (Math.random() * 160 - 80).toFixed(0) + "px");
        heart.style.setProperty("--dy", (-60 - Math.random() * 90).toFixed(0) + "px");
        heart.style.setProperty("--rot", (Math.random() * 60 - 30).toFixed(0) + "deg");
        heart.style.animationDelay = i * 35 + "ms";
        heart.style.fontSize = 10 + Math.random() * 10 + "px";
        document.body.appendChild(heart);
        heart.addEventListener("animationend", () => heart.remove());
    }
}

/* ==========================================
   START
========================================== */

const topbar = document.querySelector(".topbar");
window.addEventListener("scroll", () => topbar.classList.toggle("scrolled", window.scrollY > 8), { passive: true });

initDonorMap();
loadHospitals();
loadDonors().then(() => {
    applyDistances();
    showResults();
    return initLocationFlow();
});

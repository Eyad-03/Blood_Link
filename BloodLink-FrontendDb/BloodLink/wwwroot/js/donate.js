/* =====================================================================
   BloodLink — Donate page (/Donor/Donate)
   The form has 4 steps: blood type, contact, location, review.
   The donor card on the left fills in with every step. Then the offer is saved:
     PUT /api/profile/donor-offer   (Controllers/ProfileController.cs)
   After that the donor is "available" and shows on the /Donor/Search map.

   Location:
     - "Approximate area": the city and area are saved, no exact point (the map shows the city centre)
     - "Exact point": GPS ("Use my current location") or a click on the map
   ===================================================================== */
document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);
    Api.requireLogin(["Donor"]);

    const form = $("donorForm");
    const gpsButton = $("useLocation");

    /* Same city centres as the server (Helpers/Format.cs → Cities) */
    const CITY_CENTRES = {
        irbid: [32.5556, 35.8500], amman: [31.9539, 35.9106], zarqa: [32.0728, 36.0880],
        aqaba: [29.5321, 35.0063], salt: [32.0392, 35.7272], madaba: [31.7160, 35.7939],
        jerash: [32.2747, 35.8961], ajloun: [32.3326, 35.7517], mafraq: [32.3434, 36.2080],
        karak: [31.1853, 35.7048], tafilah: [30.8375, 35.6044], "ma'an": [30.1962, 35.7341],
        "إربد": [32.5556, 35.8500], "اربد": [32.5556, 35.8500], "عمان": [31.9539, 35.9106],
        "عمّان": [31.9539, 35.9106], "الزرقاء": [32.0728, 36.0880], "العقبة": [29.5321, 35.0063],
        "السلط": [32.0392, 35.7272], "مادبا": [31.7160, 35.7939], "جرش": [32.2747, 35.8961],
        "عجلون": [32.3326, 35.7517], "المفرق": [32.3434, 36.2080], "الكرك": [31.1853, 35.7048],
        "الطفيلة": [30.8375, 35.6044], "معان": [30.1962, 35.7341]
    };
    const DEFAULT_CITY = "Irbid";

    let mode = "approximate";          // "approximate" | "precise"
    let exactPoint = null;             // { lat, lng, accuracy, source: "gps" | "map" }
    let map = null, marker = null, areaCircle = null, accuracyCircle = null;
    let locating = false;
    let step = 0;                      // 0 blood type, 1 contact, 2 location, 3 review, 4 sent
    let sending = false;               // true while the offer is on its way, so it is not sent twice

    /* ---------- Helpers ---------- */
    const checked = name => form.querySelector(`input[name="${name}"]:checked`)?.value || "";
    const escapeHtml = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const CONTACT = { phone: "Phone call", sms: "SMS", email: "Email" };

    function cityText() {
        return ($("city").value || "").split(",")[0].trim() || DEFAULT_CITY;
    }

    function cityCentre() {
        const key = cityText().toLowerCase();
        return CITY_CENTRES[key] || CITY_CENTRES[cityText()] || null;
    }

    function setMode(next) {
        mode = next;
        const radio = form.querySelector(`input[name="locationMode"][value="${next}"]`);
        if (radio) radio.checked = true;
    }

    /* ---------- Status box (replaces alert) ---------- */
    function showStatus(kind, title, text, actions = []) {
        const box = $("locStatus");
        box.hidden = false;
        box.className = "loc-status " + kind;
        $("locStatusTitle").textContent = title;
        $("locStatusText").innerHTML = text;
        const holder = $("locStatusActions");
        holder.innerHTML = "";
        actions.forEach(a => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = a.primary ? "status-btn primary" : "status-btn";
            b.textContent = a.label;
            b.addEventListener("click", a.onClick);
            holder.appendChild(b);
        });
    }

    function hideStatus() { $("locStatus").hidden = true; }

    /* ---------- Map ---------- */
    const pinIcon = L => L.divIcon({
        className: "donate-pin",
        html: '<div class="dp"><span class="dp-pulse"></span><svg viewBox="0 0 44 54" aria-hidden="true">' +
            '<path d="M22 52C22 52 4 33.5 4 21a18 18 0 1 1 36 0C40 33.5 22 52 22 52Z"/>' +
            '<circle cx="22" cy="21" r="8"/></svg></div>',
        iconSize: [44, 54],
        iconAnchor: [22, 52]
    });

    function initMap() {
        if (!$("locationMap") || typeof L === "undefined") {
            showStatus("error", "The map could not load", "Check your internet connection and refresh the page.");
            return;
        }

        const start = (exactPoint && [exactPoint.lat, exactPoint.lng]) || cityCentre() || CITY_CENTRES.irbid;
        map = L.map($("locationMap"), { zoomControl: false, scrollWheelZoom: false }).setView(start, 12);
        L.control.zoom({ position: "bottomright" }).addTo(map);
        map.attributionControl.setPrefix(false);
        map.attributionControl.setPosition("bottomleft");

        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        }).addTo(map);

        marker = L.marker(start, { icon: pinIcon(L), draggable: false, keyboard: false }).addTo(map);

        marker.on("dragend", () => {
            const p = marker.getLatLng();
            exactPoint = { lat: p.lat, lng: p.lng, accuracy: null, source: "map" };
            render();
        });

        // Click on the map = choose an exact point
        map.on("click", e => {
            exactPoint = { lat: e.latlng.lat, lng: e.latlng.lng, accuracy: null, source: "map" };
            setMode("precise");
            hideStatus();
            render(true);
        });

        // Scroll-zoom only after the map is clicked (so the page scrolls normally)
        map.once("focus", () => map.scrollWheelZoom.enable());
    }

    /* Draw the pin, circles and label for the current choice */
    function render(pan) {
        const label = $("locationLabel");
        const chip = $("locationChip");
        const hint = $("mapHint");

        if (areaCircle) { map?.removeLayer(areaCircle); areaCircle = null; }
        if (accuracyCircle) { map?.removeLayer(accuracyCircle); accuracyCircle = null; }

        if (mode === "precise" && exactPoint) {
            const ll = [exactPoint.lat, exactPoint.lng];
            showFormError("");   // the point is set now, so "Set your exact point first" is no longer true
            const acc = exactPoint.accuracy ? ` · ±${Math.round(exactPoint.accuracy)} m` : "";
            label.textContent = `Exact point${exactPoint.source === "gps" ? " (GPS)" : " (picked on map)"}${acc}`;
            chip.className = "map-chip exact";
            hint.textContent = "Drag the pin or click the map to adjust";

            if (map) {
                marker.setLatLng(ll).setOpacity(1);
                marker.dragging?.enable();
                if (exactPoint.accuracy && exactPoint.accuracy < 2000) {
                    accuracyCircle = L.circle(ll, {
                        radius: exactPoint.accuracy, weight: 1, color: "#2f6bff",
                        fillColor: "#2f6bff", fillOpacity: .1, interactive: false
                    }).addTo(map);
                }
                if (pan) map.flyTo(ll, Math.max(map.getZoom(), 15), { duration: .7 });
            }
        } else if (mode === "precise") {
            const centre = cityCentre() || CITY_CENTRES.irbid;
            label.textContent = "Exact point not set yet";
            chip.className = "map-chip waiting";
            hint.textContent = "Use your current location, or click the map to place the pin";
            if (map) {
                marker.setLatLng(centre).setOpacity(.45);
                marker.dragging?.disable();
                if (pan) map.flyTo(centre, 13, { duration: .7 });
            }
        } else {
            const centre = cityCentre();
            label.textContent = centre
                ? `Approximate area · ${cityText()}`
                : `Approximate area · ${cityText()} (not on the map)`;
            chip.className = "map-chip approx";
            hint.textContent = "People see the city and area you typed. Click the map if you want to set an exact point.";
            if (map && centre) {
                marker.setLatLng(centre).setOpacity(1);
                marker.dragging?.disable();
                areaCircle = L.circle(centre, {
                    radius: 3500, weight: 1.5, dashArray: "5 7", color: "#c91835",
                    fillColor: "#c91835", fillOpacity: .06, interactive: false
                }).addTo(map);
                if (pan) map.flyTo(centre, 12, { duration: .7 });
            }
        }

        renderSteps();
    }

    /* ---------- GPS ---------- */
    function setLocating(on) {
        locating = on;
        gpsButton.disabled = on;
        gpsButton.classList.toggle("loading", on);
        gpsButton.querySelector(".gps-text").textContent = on ? "Finding you…" : "Use my current location";
    }

    const pickOnMap = {
        label: "Pick on the map instead",
        onClick: () => {
            setMode("precise");
            hideStatus();
            render(true);
            $("locationMap").scrollIntoView({ behavior: "smooth", block: "center" });
        }
    };
    const tryAgain = { label: "Try again", primary: true, onClick: () => requestGps() };

    async function permissionState() {
        try {
            if (navigator.permissions?.query) return (await navigator.permissions.query({ name: "geolocation" })).state;
        } catch { /* not supported */ }
        return "unknown";
    }

    async function explainError(error) {
        const state = await permissionState();

        if (error.code === 1 && state === "denied") {
            showStatus("error", "Location is blocked for this site",
                "Click the <b>🔒 / ⓘ icon</b> on the left of the address bar → <b>Location</b> → <b>Allow</b>, then press <b>Try again</b>.",
                [tryAgain, pickOnMap]);
        } else if (error.code === 1 || error.code === 2) {
            showStatus("error", "Your device's location is turned off",
                "On Windows open <b>Settings → Privacy &amp; security → Location</b> and turn on <b>Location services</b> " +
                "and <b>Let desktop apps access your location</b>. You can also simply pick your point on the map.",
                [tryAgain, pickOnMap]);
        } else {
            showStatus("error", "Finding your location took too long",
                "Your connection or GPS signal may be weak. Try again, or pick your point on the map.",
                [tryAgain, pickOnMap]);
        }
    }

    function getPosition(options) {
        return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
    }

    async function requestGps() {
        if (locating) return;

        if (!window.isSecureContext) {
            showStatus("error", "Location needs a secure page",
                "Browsers only share location on <b>https://</b> or <b>localhost</b>. Open the site that way, or pick your point on the map.",
                [pickOnMap]);
            return;
        }
        if (!navigator.geolocation) {
            showStatus("error", "Location is not supported", "This browser can't share its location. Pick your point on the map instead.", [pickOnMap]);
            return;
        }

        setMode("precise");
        render();
        setLocating(true);
        showStatus("info", "Finding your location…", "If your browser asks, choose <b>Allow</b>.");

        try {
            let pos;
            try {
                // Fast first try (Wi-Fi / network location), then a precise one
                pos = await getPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
            } catch (err) {
                if (err.code === 1) throw err;
                pos = await getPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
            }

            const { latitude, longitude, accuracy } = pos.coords;
            exactPoint = { lat: latitude, lng: longitude, accuracy, source: "gps" };
            showStatus("success", "Location found",
                `Accuracy about ±${Math.round(accuracy)} m. Drag the pin if it's not exactly right.`);
            setTimeout(() => { if ($("locStatus").classList.contains("success")) hideStatus(); }, 5000);
            render(true);
        } catch (error) {
            await explainError(error);
            render();
        } finally {
            setLocating(false);
        }
    }

    gpsButton?.addEventListener("click", requestGps);

    /* Switching the radio: "Exact point" starts GPS when no point is set yet */
    form.addEventListener("change", e => {
        if (e.target.name === "locationMode") {
            setMode(e.target.value);
            if (mode === "approximate") hideStatus();
            render(true);
            if (mode === "precise" && !exactPoint) requestGps();
            return;
        }
        renderSteps();
    });

    let cityTimer = null;
    $("city").addEventListener("input", () => {
        clearTimeout(cityTimer);
        cityTimer = setTimeout(() => render(mode === "approximate"), 350);
    });

    form.addEventListener("input", () => { showFormError(""); renderSteps(); });

    /* ---------- Steps ---------- */
    const NEXT_LABELS = ["Continue to contact", "Continue to location", "Review my offer", "Submit donor offer"];

    // What is missing in step n? Returns [message, field to focus], or null when the step is complete.
    function stepProblem(n) {
        if (n === 0) return checked("bloodType") ? null : ["Please choose your blood type."];
        if (n === 1) {
            if ($("fullName").value.trim().length < 2) return ["Please enter your full name.", $("fullName")];
            if (!/^[+\d][\d\s-]{6,}$/.test($("phone").value.trim())) return ["Please enter a valid phone number.", $("phone")];
        }
        if (n === 2) {
            if (!$("city").value.trim()) return ["Please enter your city.", $("city")];
            if (mode === "precise" && !exactPoint) return ["Set your exact point first: use your current location or click the map. Or choose Approximate area."];
        }
        if (n === 3 && !($("shareConsent").checked && $("availabilityConsent").checked))
            return ["Please accept both confirmations.", $("shareConsent").checked ? $("availabilityConsent") : $("shareConsent")];
        return null;
    }

    // Show step n and move the keyboard focus to its title
    function goTo(n, focus = true) {
        step = n;
        document.querySelectorAll("[data-step]").forEach(x => { x.hidden = Number(x.dataset.step) !== n; });
        showFormError("");
        $("stepButtons").hidden = n === 4;
        $("backBtn").hidden = n === 0;
        $("submitBtn").textContent = NEXT_LABELS[n] || "";

        if (n === 2) {   // the map needs a visible box, so it is created the first time this step opens
            if (map) map.invalidateSize(); else initMap();
            render(true);
        }
        renderSteps();
        if (!focus) return;
        document.querySelector(`[data-step="${n}"] h1`).focus({ preventScroll: true });
        if (form.getBoundingClientRect().top < 0) window.scrollTo({ top: 0, behavior: "smooth" });
    }

    // Can someone with type "to" receive red cells from type "from"?
    // 1) every letter of the donor must exist in the receiver (O has no letters, so it fits everyone)
    // 2) a positive donor can only give to a positive receiver
    const TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
    function canGive(from, to) {
        const letters = from.slice(0, -1).replace("O", "");
        return [...letters].every(x => to.includes(x)) && (from.endsWith("-") || to.endsWith("+"));
    }

    // The pink box under the blood types: "Your A+ blood can help 2 types"
    function renderHelp(blood) {
        $("helpBox").hidden = !blood;
        if (!blood) return;
        const ok = TYPES.filter(t => canGive(blood, t));
        const list = ok.length > 1 ? `${ok.slice(0, -1).join(", ")} and ${ok.at(-1)}` : ok[0];
        $("helpTitle").textContent = `Your ${blood} blood can help ${ok.length === 8 ? "all 8 types" : ok.length === 1 ? "1 type" : ok.length + " types"}`;
        $("helpText").textContent = ok.length === 8 ? "Anyone can receive it." : `People with ${list} can receive it.`;
        $("helpDrops").innerHTML = TYPES.map(t => `<span class="${ok.includes(t) ? "yes" : ""}">
            <svg viewBox="0 0 200 256"><path d="M100 6C76 52 18 108 18 164a82 82 0 0 0 164 0C182 108 124 52 100 6Z"/></svg><b>${t}</b></span>`).join("");
    }

    // Progress bar, donor card and review list
    function renderSteps() {
        const name = $("fullName").value.trim(), blood = checked("bloodType"), contact = CONTACT[checked("contactMethod")];
        const place = `${$("city").value.trim() || cityText()}, ${mode === "precise" ? "exact point" : "approximate area"}`;

        [...$("stepList").children].forEach((li, i) => {
            li.className = i < step ? "done" : i === step ? "now" : "";
            const b = li.querySelector("button");
            b.disabled = step === 4 || i >= step;   // you can only go back from here
            if (i === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        });

        const card = (id, fromStep, text) => {   // a line stays faded until its step is reached
            const el = $(id), ready = step >= fromStep && !!text;
            el.textContent = ready ? text : `Step ${fromStep + 1}`;
            el.parentElement.classList.toggle("empty", !ready);
        };
        $("cardType").textContent = blood || "?";
        renderHelp(blood);
        card("cardName", 1, name);
        card("cardContact", 1, contact);
        card("cardPlace", 2, place);
        if (step < 4) $("cardState").textContent = step === 3 ? "Ready to submit" : "Your donor card";

        const rows = [["Blood type", blood], ["Contact", `${name}, ${$("phone").value.trim()}, ${contact}`], ["Location", place]];
        $("reviewList").innerHTML = rows.map(([label, text], i) =>
            `<div><dt>${label}</dt><dd>${escapeHtml(text)}</dd><button type="button" data-go="${i}" aria-label="Change ${label.toLowerCase()}">Change</button></div>`).join("");
    }

    const niceDate = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    form.addEventListener("click", e => {
        const b = e.target.closest("[data-go]");
        if (b) goTo(Number(b.dataset.go));
    });
    $("backBtn").addEventListener("click", () => goTo(step - 1));
    $("editOffer").addEventListener("click", () => goTo(0));

    /* ---------- Fill the form with what we already know ---------- */
    setMode("approximate");
    render();
    goTo(0, false);

    Api.get("/api/profile").then(p => {
        if (p.name) $("fullName").value = p.name;
        const blood = [...form.elements.bloodType].find(r => r.value === p.bloodType);
        if (blood) blood.checked = true;
        const contact = [...form.elements.contactMethod].find(r => r.value === p.contactMethod);
        if (contact) contact.checked = true;
        if (p.phone) $("phone").value = p.phone;
        if (p.location) $("city").value = p.area ? `${p.location}, ${p.area}` : p.location;

        if (p.shareLocation && p.latitude != null && p.longitude != null) {
            exactPoint = { lat: p.latitude, lng: p.longitude, accuracy: null, source: "map" };
            setMode("precise");
        }
        if (p.availableAgainOn)   // "" when the donor is not resting
            $("reviewText").textContent = `You donated recently, so people can find you from ${niceDate(p.availableAgainOn)}.`;
        render(true);
    }).catch(() => { });

    /* ---------- Submit ---------- */
    function showFormError(message) {
        const box = $("formError");
        box.textContent = message;
        box.hidden = !message;
        if (message) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // The red button: "Continue" in steps 1 to 3, "Submit" in the last one
    form.addEventListener("submit", async e => {
        e.preventDefault();
        if (sending || step === 4) return;
        showFormError("");
        for (let n = 0; n <= step; n++) {   // earlier steps are checked again, in case something changed
            const problem = stepProblem(n);
            if (!problem) continue;
            if (n !== step) goTo(n);
            showFormError(problem[0]);
            problem[1]?.focus({ preventScroll: true });
            return;
        }
        if (step < 3) return goTo(step + 1);

        const precise = mode === "precise";
        const offer = {
            fullName: $("fullName").value.trim(),
            bloodType: checked("bloodType"),
            phone: $("phone").value.trim(),
            city: $("city").value.trim(),
            contactMethod: checked("contactMethod"),
            shareExactLocation: precise,
            latitude: precise ? exactPoint.lat : null,
            longitude: precise ? exactPoint.lng : null
        };

        const submit = $("submitBtn");
        let saved;
        sending = true; submit.disabled = true; submit.textContent = "Saving…";
        try { saved = await Api.put("/api/profile/donor-offer", offer); }
        catch (err) { submit.textContent = NEXT_LABELS[3]; return showFormError(err.message); }
        finally { sending = false; submit.disabled = false; }

        // A donor who donated recently is saved too, but people see him only after the rest period.
        const word = offer.fullName.split(" ")[0], first = word[0].toUpperCase() + word.slice(1), live = saved.available;
        $("doneTitle").textContent = live ? `You're on the map, ${first}` : `Your offer is saved, ${first}`;
        $("doneText").textContent = live
            ? "People who need blood can find you now and send you requests."
            : `You donated recently, so people can find you from ${niceDate(saved.availableAgainOn)}.`;
        $("cardState").textContent = live ? "Visible to people nearby" : "Resting";
        goTo(4);
    });
});

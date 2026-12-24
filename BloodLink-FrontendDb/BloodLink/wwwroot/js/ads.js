/* =====================================================================
   BloodLink — health events page (Views/Home/Ads.cshtml)
   The events, the filters and the details window are made by the server
   (HomeController → Ads). Here is only what must move without loading the page:
     1. the details window    2. the turning cards    3. searching in Arabic
   ===================================================================== */
(function () {
  // ---------- 1. The details window ----------
  // It is in the page only when the address has ?open=5
  const dialog = document.getElementById("adDialog");
  if (dialog) {
    dialog.showModal();
    // Press × or outside the window → close it
    dialog.addEventListener("click", (e) => { if (e.target === dialog || e.target.closest("[data-close]")) dialog.close(); });
    // Closed? Remove "open" from the address, so it does not open again when the page is refreshed.
    dialog.addEventListener("close", () => {
      const address = new URL(location.href);
      address.searchParams.delete("open");
      history.replaceState(null, "", address);
    });
  }

  // ---------- 2. The turning cards ----------
  const carousel = document.getElementById("carousel");
  if (carousel) {
    const TURN_EVERY_MS = 6000;   // the cards turn alone until the visitor uses them
    const stage = document.getElementById("cfStage");
    const cards = [...stage.children];
    const dots = [...document.querySelectorAll("#cfDots button")];
    const side = document.documentElement.dir === "rtl" ? -1 : 1;   // in Arabic the next card is on the left

    // Start with the event of the open window. No window (or it is not in the cards)? Start with the first card.
    const openId = new URLSearchParams(location.search).get("open");
    let current = Math.max(0, cards.findIndex((card) => card.dataset.id === openId));

    // Gives every card its place: 0 = middle, -1 and 1 = beside it, -2 and 2 = far, anything else = hidden.
    // The CSS (.cf-card[data-place]) does the 3D position and the movement.
    const placeCards = () => {
      const n = cards.length;
      cards.forEach((card, i) => {
        let place = (i - current + n) % n;
        if (place > n / 2) place -= n;          // the shorter way around the circle
        card.dataset.place = Math.abs(place) > 2 ? "hidden" : place;
        card.setAttribute("aria-hidden", place !== 0);
      });
      dots.forEach((dot, i) => {
        if (i === current) dot.setAttribute("aria-current", "true"); else dot.removeAttribute("aria-current");
        dot.style.setProperty("--c", cards[current].style.getPropertyValue("--c"));
      });
    };
    const turnTo = (i) => { current = (i + cards.length) % cards.length; placeCards(); };
    placeCards();
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.add("ready")));   // from now on they move slowly

    // The cards turn alone. They wait while the mouse or the keyboard is on them, and stop after the visitor turns them.
    const noMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const autoTurn = noMotion ? null : setInterval(() => {
      if (document.hidden || dialog?.open || carousel.matches(":hover, :focus-within")) return;
      turnTo(current + 1);
    }, TURN_EVERY_MS);
    const userTurn = (i) => { clearInterval(autoTurn); turnTo(i); };

    // The arrows, the dots and the keyboard (one card has no arrows, so "?.")
    document.getElementById("cfPrev")?.addEventListener("click", () => userTurn(current - 1));
    document.getElementById("cfNext")?.addEventListener("click", () => userTurn(current + 1));
    dots.forEach((dot, i) => dot.addEventListener("click", () => userTurn(i)));
    carousel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") userTurn(current - side);
      if (e.key === "ArrowRight") userTurn(current + side);
    });

    // Drag or swipe
    let startX = null, dragged = false;
    stage.addEventListener("dragstart", (e) => e.preventDefault());   // do not drag the link itself
    stage.addEventListener("pointerdown", (e) => { startX = e.clientX; dragged = false; });
    window.addEventListener("pointercancel", () => { startX = null; });
    window.addEventListener("pointerup", (e) => {
      if (startX === null) return;
      const moved = e.clientX - startX;
      startX = null;
      if (Math.abs(moved) < 50) return;
      dragged = true;                           // so the click after the drag does not open an event
      userTurn(current + (moved < 0 ? side : -side));
    });

    // A click on a side card brings it to the middle; a click on the middle card opens its details.
    // true = before the link "View details" gets the click.
    stage.addEventListener("click", (e) => {
      const card = e.target.closest(".cf-card");
      if (dragged || !card) { dragged = false; e.preventDefault(); e.stopPropagation(); return; }
      if (e.target.closest(".cf-open")) return;   // a normal link
      const i = cards.indexOf(card);
      if (i === current) card.querySelector(".cf-open").click(); else userTurn(i);
    }, true);
  }

  // ---------- 3. Searching in Arabic ----------
  // The data is in English. "جلدية" → we find the department in the filter menu that has this word
  // ("الأمراض الجلدية") and send its English name ("Dermatology") with the form.
  const filters = document.getElementById("eventFilters");
  filters.addEventListener("submit", () => {
    const word = filters.elements.search.value.trim();
    if (!/[\u0600-\u06FF]/.test(word)) return;   // no Arabic letters
    const option = [...filters.querySelectorAll("[name=department] option, [name=type] option")]
      .find((o) => o.value && o.textContent.includes(word));
    filters.elements.english.value = option ? option.value : toEnglish(word);
    filters.elements.english.disabled = false;
  });
})();

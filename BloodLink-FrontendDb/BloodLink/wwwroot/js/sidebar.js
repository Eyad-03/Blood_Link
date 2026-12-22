// Sidebar of the Admin, Hospital and Conference dashboards.
// The light shape behind the open section is one element (.side-pill).
// When another section opens, we move it to the new link and CSS animates the move.
(() => {
  const sidebar = document.getElementById("sidebar");
  const pill = sidebar?.querySelector(".side-pill");
  if (!pill) return;

  function movePill() {
    const active = sidebar.querySelector(".nav-item.active");
    pill.hidden = !active;
    if (!active) return;
    pill.style.height = active.offsetHeight + "px";
    pill.style.transform = `translateY(${active.offsetTop}px)`;
  }

  movePill();
  // Turn the animation on after the first placement, so the shape does not slide in on page load
  requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add("ready")));

  // The page scripts put the "active" class on the open section; follow that change
  const watcher = new MutationObserver(movePill);
  sidebar.querySelectorAll(".nav-item").forEach(link =>
    watcher.observe(link, { attributes: true, attributeFilter: ["class"] }));
  // The links can shift a little when the window or the font changes
  window.addEventListener("resize", movePill);
  document.fonts.ready.then(movePill);
})();

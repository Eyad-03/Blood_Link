/* =====================================================================
   BloodLink — the moving parts of the navbar
   The links and the profile menu are written by Views/Shared/_Navbar.cshtml.
   The home page, the dashboards, Ads and Hall have their own header:
   sections 3 to 5 put the user's name and links there.
   ===================================================================== */
(function () {
  // ---------- 1. The red box behind the open page ----------
  // It slides to the link under the mouse (or the keyboard focus), then goes back.
  const links = document.getElementById("nbLinks");
  if (links) {
    const pill = links.querySelector(".nb-pill");
    const movePill = (link, animate) => {
      links.querySelectorAll("a").forEach((a) => a.classList.toggle("lit", a === link));
      // The first time it appears it should not slide in from the left edge.
      pill.classList.toggle("move", animate && pill.style.opacity === "1");
      pill.style.opacity = link ? "1" : "0";
      if (!link) return;
      pill.style.width = link.offsetWidth + "px";
      pill.style.transform = `translateX(${link.offsetLeft}px)`;
    };
    const openPage = () => links.querySelector("a[aria-current]");
    links.addEventListener("mouseover", (e) => { const a = e.target.closest("a"); if (a) movePill(a, true); });
    links.addEventListener("mouseleave", () => movePill(openPage(), true));
    links.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) movePill(e.target.closest("a"), true); });
    links.addEventListener("focusout", () => movePill(openPage(), true));
    // Runs once now, and again when the font loads or the window changes size.
    new ResizeObserver(() => movePill(openPage(), false)).observe(links);
  }

  // ---------- 2. Open and close the profile menu ----------
  const menu = document.getElementById("profileMenu");
  if (menu) {
    const toggle = document.getElementById("profileMenuToggle");
    const dropdown = document.getElementById("profileDropdown");
    const setOpen = (open) => {
      dropdown.hidden = !open;
      menu.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => setOpen(dropdown.hidden));
    document.addEventListener("click", (e) => { if (!menu.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !dropdown.hidden) { setOpen(false); toggle.focus(); }
    });
  }

  const user = window.currentUser || null;   // written by _CurrentUser.cshtml
  const home = "/Account/MyPage";            // opens the first page of the user's role (AccountController)
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

  // ---------- 3. Dashboards (hospital / admin): show the real name ----------
  const userInfo = document.querySelector(".topbar .user-info b");
  if (userInfo && user) {
    userInfo.textContent = user.name;
    const avatar = document.querySelector(".topbar .user-avatar");
    if (avatar) avatar.textContent = initials(user.name);
  }

  // ---------- 4. Home page buttons ----------
  if (user) {
    const dashboard = `<a href="${home}" class="nav-cta" data-magnetic>My dashboard <span>→</span></a>`;
    const actions = document.querySelector(".navbar .nav-actions");
    if (actions) actions.innerHTML = dashboard;
    const mobile = document.querySelector(".navbar .nav-mobile-actions");
    if (mobile) mobile.innerHTML = `<a href="/" class="login-link" data-logout>Sign out</a>` + dashboard;
  }

  // ---------- 5. Small public headers (Ads, Hall): add Home + the user's dashboard ----------
  document.querySelectorAll("[data-extra-nav]").forEach((el) => {
    const cls = el.dataset.extraNav;   // the CSS class the links of that page use
    let html = `<a class="${cls}" href="/">Home</a>`;
    html += user ? `<a class="${cls}" href="${home}">My dashboard</a>` : `<a class="${cls}" href="/Account/Login">Log in</a>`;
    el.insertAdjacentHTML("afterbegin", html);
  });
})();

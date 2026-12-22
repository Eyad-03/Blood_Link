/* =====================================================================
   BloodLink — navbar for each role
   Donor, "needs blood" and profile pages load it with <partial name="_Navbar" />.
   The other pages load it after their own header:  <script src="/js/nav.js"></script>

   The signed-in user (saved by login.js / api.js in localStorage) decides
   which links appear. To add or change a link, edit the NAV object below.
   ===================================================================== */
(function () {
  // ---------- 1. The links of every role ----------
  // main     = links in the navbar (icon = a name from ICONS below)
  // dropdown = links in the profile menu (Sign out is added automatically)
  const NAV = {
    Guest: {
      label: "Guest",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "pin", text: "Find Donors", href: "/Donor/Search" },
        { icon: "building", text: "List your venue", href: "/Hall/List" },
        { icon: "calendar", text: "Health events", href: "/Home/Ads" }
      ],
      dropdown: [
        { icon: "login", text: "Log in", small: "Sign in to your account", href: "/Account/Login" },
        { icon: "plus", text: "Create account", small: "Join BloodLink", href: "/Account/Register" }
      ]
    },
    Donor: {
      label: "Blood donor",
      home: "/Donor/Requests",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "list", text: "Requests for me", href: "/Donor/Requests" },
        { icon: "calendar", text: "Book Donation", href: "/Donor/Appointments" },
        { icon: "drop", text: "Donate", href: "/Donor/Donate" }
      ],
      dropdown: [
        { icon: "user", text: "My profile", small: "Donations and certificate", href: "/Account/Profile" },
        { icon: "calendar", text: "My appointments", small: "Your visits and their status", href: "/Donor/MyAppointments" },
        { icon: "flag", text: "Report an issue", small: "Tell us about a problem", href: "/Home/Report" }
      ]
    },
    Recipient: {
      label: "Needs blood",
      home: "/Donor/Search",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "pin", text: "Find Donors", href: "/Donor/Search" },
        { icon: "list", text: "My Requests", href: "/Recipient/Requests" },
        { icon: "calendar", text: "Health events", href: "/Home/Ads" }
      ],
      dropdown: [
        { icon: "user", text: "My profile", small: "View your personal details", href: "/Account/Profile" },
        { icon: "flag", text: "Report an issue", small: "Tell us about a problem", href: "/Home/Report" }
      ]
    },
    Hospital: {
      label: "Hospital staff",
      home: "/Hospital",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "grid", text: "Dashboard", href: "/Hospital" },
        { icon: "building", text: "Book a hall", href: "/Hospital#hall-browse" },
        { icon: "calendar", text: "Health events", href: "/Home/Ads" }
      ],
      dropdown: [
        { icon: "grid", text: "Hospital dashboard", small: "Stock, appointments, ads", href: "/Hospital" },
        { icon: "list", text: "My hall bookings", small: "Track and pay bookings", href: "/Hospital#hall-bookings" },
        { icon: "user", text: "My profile", small: "View your personal details", href: "/Account/Profile" }
      ]
    },
    Admin: {
      label: "Administrator",
      home: "/Admin",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "grid", text: "Admin console", href: "/Admin" },
        { icon: "building", text: "List your venue", href: "/Hall/List" },
        { icon: "calendar", text: "Health events", href: "/Home/Ads" }
      ],
      dropdown: [
        { icon: "grid", text: "Admin console", small: "Accounts, bookings, reports", href: "/Admin" },
        { icon: "user", text: "My profile", small: "View your personal details", href: "/Account/Profile" }
      ]
    },
    ConferenceSupervisor: {
      label: "Conference supervisor",
      home: "/Conference",
      main: [
        { icon: "home", text: "Home", href: "/" },
        { icon: "grid", text: "Conference desk", href: "/Conference" },
        { icon: "building", text: "List your venue", href: "/Hall/List" },
        { icon: "calendar", text: "Health events", href: "/Home/Ads" }
      ],
      dropdown: [
        { icon: "grid", text: "Conference desk", small: "Hall booking requests", href: "/Conference" },
        { icon: "user", text: "My profile", small: "View your personal details", href: "/Account/Profile" }
      ]
    }
  };

  // ---------- 2. Who is signed in? ----------
  let user = null;
  try { user = JSON.parse(localStorage.getItem("bloodlinkUser") || "null"); } catch { user = null; }
  if (!localStorage.getItem("bloodlinkToken")) user = null;
  const role = user && NAV[user.role] ? user.role : "Guest";
  const nav = NAV[role];
  // The first page of the signed-in user. If the role is unknown (e.g. an old copy of this file
  // in the browser cache), go to the home page instead of a broken "/undefined" link.
  const home = nav.home || "/";

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const isCurrent = (href) => href === "/" ? location.pathname === "/" : location.pathname.toLowerCase().startsWith(href.toLowerCase());

  // Line icons, used by name in the NAV object above.
  const ICONS = {
    home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
    pin: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    list: "M7 3h10a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2V4a1 1 0 0 1 1-1zM9.5 8h5M9.5 12h5",
    calendar: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10.5h16M8 3.5V7M16 3.5V7",
    drop: "M12 3s-6.5 7-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10 12 3 12 3z",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    building: "M5 21V4h9v17M14 9h5v12M3 21h18M8.5 8h2M8.5 12h2M8.5 16h2",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0",
    flag: "M6 21V4h11l-2 4 2 4H6",
    login: "M10 17l5-5-5-5M15 12H4M14 4h5v16h-5",
    logout: "M14 17l5-5-5-5M19 12H8M10 4H5v16h5",
    plus: "M12 5v14M5 12h14",
    down: "M7 10l5 5 5-5"
  };
  const icon = (name) => `<svg class="nb-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  const current = (link) => link.href !== "/" && isCurrent(link.href) ? ' aria-current="page"' : "";

  // ---------- 3. Navbar links (Views/Shared/_Navbar.cshtml) ----------
  const links = document.getElementById("nbLinks");
  if (links) {
    links.innerHTML = `<span class="nb-pill"></span>` +
      nav.main.map((link) => `<a href="${link.href}"${current(link)}>${icon(link.icon)}<span>${esc(link.text)}</span></a>`).join("");

    // The red box: behind the open page, and it slides to the link under the mouse (or the keyboard focus).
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

  // ---------- 4. Profile button and its menu ----------
  const menu = document.getElementById("profileMenu");
  if (menu) {
    const name = user ? user.name : "Guest";
    const toggle = document.getElementById("profileMenuToggle");
    const dropdown = document.getElementById("profileDropdown");

    toggle.setAttribute("aria-label", "Account menu, " + name);
    toggle.innerHTML = `<span class="nb-avatar">${esc(initials(name))}</span>
      <span class="nb-name"><b>${esc(name)}</b><small>${esc(user ? nav.label : "Welcome to BloodLink")}</small></span>${icon("down")}`;

    const item = (l, extra = "") => `<a href="${l.href}"${extra}><i>${icon(l.icon)}</i><span><b>${esc(l.text)}</b>${l.small ? `<small>${esc(l.small)}</small>` : ""}</span></a>`;
    dropdown.innerHTML = `
      <div class="nb-user"><b>${esc(user ? name : "Guest account")}</b><small>${esc(user ? user.email : "Sign in to manage your profile")}</small></div>
      ${nav.main.map((l) => item(l, ` class="only-small"${current(l)}`)).join("")}
      ${nav.dropdown.map((l) => item(l)).join("")}
      ${user ? item({ icon: "logout", text: "Sign out", href: "/" }, " data-logout") : ""}`;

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

  // ---------- 5. Dashboards (hospital / admin): show the real name ----------
  const userInfo = document.querySelector(".topbar .user-info b");
  if (userInfo && user) {
    userInfo.textContent = user.name;
    const avatar = document.querySelector(".topbar .user-avatar");
    if (avatar) avatar.textContent = initials(user.name);
  }

  // ---------- 6. Home page buttons ----------
  if (user) {
    const dashboard = `<a href="${home}" class="nav-cta" data-magnetic>My dashboard <span>→</span></a>`;
    const actions = document.querySelector(".navbar .nav-actions");
    if (actions) actions.innerHTML = dashboard;
    const mobile = document.querySelector(".navbar .nav-mobile-actions");
    if (mobile) mobile.innerHTML = `<a href="/" class="login-link" data-logout>Sign out</a>` + dashboard;
  }

  // ---------- 7. Notifications bell (donor and "needs blood" pages) ----------
  // js/notifications.js adds the bell next to the profile menu and fills the dropdown.
  if (user && (role === "Donor" || role === "Recipient") && menu) {
    const script = document.createElement("script");
    script.src = "/js/notifications.js";
    document.head.appendChild(script);
  }

  // ---------- 8. Small public headers (Ads, Hall): add Home + the user's dashboard ----------
  document.querySelectorAll("[data-extra-nav]").forEach((el) => {
    const cls = el.dataset.extraNav;   // the CSS class the links of that page use
    let html = `<a class="${cls}" href="/">Home</a>`;
    html += user ? `<a class="${cls}" href="${home}">My dashboard</a>` : `<a class="${cls}" href="/Account/Login">Log in</a>`;
    el.insertAdjacentHTML("afterbegin", html);
  });
})();

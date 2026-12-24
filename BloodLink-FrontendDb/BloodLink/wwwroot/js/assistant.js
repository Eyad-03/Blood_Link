/* =====================================================================
   BloodLink Data Assistant — the "Ask BloodLink" button inside the Hospital and Admin dashboards.
   Add to a page (after api.js):
     <link rel="stylesheet" href="/css/chatbot.css">     (button + window)
     <link rel="stylesheet" href="/css/assistant.css">   (messages, tables, charts, cards)
     <script src="/js/assistant.js" defer></script>

   Design: it follows the site's heartbeat identity: the blood-drop brand mark that beats,
   an ECG line in the header and while it is thinking, the dark navy + crimson colours of the sidebar.

   Questions go to POST /api/assistant (Controllers/AssistantController.cs).
   The answer is { reply, blocks, org }:
     reply  = the text written by the AI model
     blocks = tables, bar charts and Confirm cards made by the server from the database
   Every table can be downloaded as a CSV file (opens in Excel) and the whole answer can be
   printed / saved as PDF (a report template: header, summary, tables, charts, footer).
   A hospital can also ask for actions ("approve Ahmad's appointment at 10"). The server answers with an
   "action" block = a Confirm card. Nothing changes until the user presses Confirm (POST /api/assistant/confirm).
   ===================================================================== */
(function () {
  // Only for signed-in hospital and admin users.
  const user = window.currentUser;   // written by _CurrentUser.cshtml
  if (!user || (user.role !== "Hospital" && user.role !== "Admin")) return;
  const isAdmin = user.role === "Admin";

  const STORE_KEY = "bloodlinkAssistantChat";

  /* ---------- icons (small inline SVGs, same line style as the dashboard) ---------- */
  const DROP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5s-6.5 7.2-6.5 11.8a6.5 6.5 0 0013 0C18.5 9.7 12 2.5 12 2.5z"/></svg>';
  const ECG = "M0 22H64l8-5 6 5h12l6-15 10 30 8-21 6 6h30l6-4 6 4H300";
  const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="ico">${d}</svg>`;
  const ICON = {
    drop: I('<path d="M12 3s-6 6.6-6 10.8a6 6 0 0012 0C18 9.6 12 3 12 3z"/>'),
    calendar: I('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>'),
    alert: I('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>'),
    chart: I('<path d="M5 20V11M12 20V5M19 20v-7"/>'),
    pin: I('<path d="M12 21s7-6.2 7-11.2A7 7 0 005 9.8C5 14.8 12 21 12 21z"/><circle cx="12" cy="10" r="2.4"/>'),
    shield: I('<path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>'),
    cash: I('<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="12" cy="12" r="2.6"/>'),
    check: I('<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.6 2.6L16 9.6"/>'),
    table: I('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M4 10h16M10 10v9"/>'),
    download: I('<path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/>'),
    print: I('<path d="M7 9V4h10v5M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/>'),
    send: I('<path d="M4 12l16-8-6 16-3-7z"/>'),
    reset: I('<path d="M4 12a8 8 0 108-8H8M8 4L5 7l3 3"/>'),
    close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
    lock: I('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/>')
  };

  // The assistant character: a blood drop with eyes, a headset and a microphone (animated with CSS, see chatbot.css).
  // The gradient is defined once in the page (#blMascotGr) so every copy can use it.
  const MASCOT = `<svg class="bm" viewBox="0 0 48 52" aria-hidden="true"><g class="bm-all">
    <path class="bm-body" d="M24 3C24 3 8.5 19.5 8.5 30.5a15.5 15.5 0 0031 0C39.5 19.5 24 3 24 3z"/>
    <path class="bm-shine" d="M17 24c-2 3-2.8 6-2.2 9 .2-3.4 1.6-6.4 4-9z"/>
    <path class="bm-band" d="M8 29C8 12.5 40 12.5 40 29"/>
    <rect class="bm-cup" x="4.4" y="25" width="6.4" height="10.5" rx="3.2"/><rect class="bm-cup" x="37.2" y="25" width="6.4" height="10.5" rx="3.2"/>
    <circle class="bm-dot" cx="7.6" cy="30.2" r="1.3"/><circle class="bm-dot" cx="40.4" cy="30.2" r="1.3"/>
    <g class="bm-eyes"><ellipse class="bm-eye" cx="18.3" cy="29" rx="3.7" ry="4.4"/><ellipse class="bm-eye" cx="29.7" cy="29" rx="3.7" ry="4.4"/>
      <g class="bm-pupils"><circle cx="18.6" cy="29.6" r="1.9"/><circle cx="30" cy="29.6" r="1.9"/></g></g>
    <path class="bm-mouth" d="M21 36.3q3 2.6 6 0"/>
    <g class="bm-mic"><path class="bm-arm" d="M41 35.5c0 5-4 7.6-8.6 7.6"/><circle class="bm-dot" cx="31.6" cy="43.1" r="2.1"/><circle class="bm-ring" cx="31.6" cy="43.1" r="1.6"/></g>
  </g></svg>`;

  const QUICK = isAdmin
    ? [["shield", "What is waiting for me today?", "Pending items"], ["chart", "Monthly report", "This month vs last"], ["cash", "Payments summary", "30% / 70% split"],
       ["drop", "Which blood types have a shortage?", "Supply vs demand"], ["alert", "Any suspicious activity?", "Signals to check"]]
    : [["drop", "How much blood do I have?", "Current stock"], ["calendar", "Who has an appointment today?", "Today's schedule"], ["alert", "Which blood type is running low?", "Stock alerts"],
       ["chart", "Appointments report", "Done, declined, reasons"], ["pin", "Nearest available O- donors", "Find donors"], ["check", "Show my pending appointments", "Approve or decline"]];

  let messages = [];   // [{ role, content }] — the text only (this is what we send to the server)
  let busy = false;
  try { messages = JSON.parse(sessionStorage.getItem(STORE_KEY) || "[]"); } catch { messages = []; }
  const save = () => { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-16))); } catch { } };

  /* ---------- build the button and the window ---------- */
  const root = document.createElement("div");
  root.className = "bl-bot bl-assist";
  root.innerHTML = `
    <section class="bl-bot-panel" role="dialog" aria-label="BloodLink data assistant" hidden>
      <header class="bl-bot-head">
        <svg class="bl-bot-ecg" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="${ECG}"/><path class="run" d="${ECG}"/></svg>
        <span class="bl-bot-avatar" aria-hidden="true">${MASCOT}</span>
        <div class="bl-bot-title"><b>Blood<span>Link</span> Assistant</b><small><i class="live"></i>${isAdmin ? "Admin console · live data" : "Hospital portal · live data"}</small></div>
        <button class="bl-bot-icon-btn" type="button" data-bot-clear title="New chat" aria-label="New chat">${ICON.reset}</button>
        <button class="bl-bot-icon-btn" type="button" data-bot-close aria-label="Close">${ICON.close}</button>
      </header>
      <div class="bl-bot-body" aria-live="polite"></div>
      <form class="bl-bot-form">
        <input type="text" maxlength="500" placeholder="Ask about your data… / اسأل عن بياناتك…" aria-label="Your question" dir="auto" autocomplete="off">
        <button type="submit" aria-label="Send">${ICON.send}</button>
      </form>
      <p class="bl-bot-note">${ICON.lock}${isAdmin ? "Read-only · numbers come from the database" : "Numbers come from the database · changes need your Confirm"}</p>
    </section>
    <button class="bl-bot-fab" type="button" aria-label="Open BloodLink data assistant">
      ${MASCOT}<span class="bl-bot-hint">Ask BloodLink</span>
    </button>
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="blMascotGr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5d78"/><stop offset="1" stop-color="#b5122f"/></linearGradient></defs></svg>`;
  document.body.appendChild(root);

  const panel = root.querySelector(".bl-bot-panel");
  const body = root.querySelector(".bl-bot-body");
  const form = root.querySelector(".bl-bot-form");
  const input = form.querySelector("input");
  const sendBtn = form.querySelector("button");

  /* ---------- small helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const format = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");

  // Status words get a coloured badge (green = good, amber = attention, red = problem).
  const BADGE = {
    ok: "good", active: "good", approved: "good", paid: "good", completed: "good", eligible: "good", verified: "good", confirmed: "good",
    low: "warn", pending: "warn", pendingapproval: "warn", review: "warn", new: "warn", normal: "info",
    critical: "bad", outofstock: "bad", rejected: "bad", declined: "bad", cancelled: "bad", urgent: "bad", shortage: "bad", blocked: "bad", hidden: "bad"
  };
  const cellHtml = (v) => {
    const t = String(v ?? "");
    const kind = BADGE[t.toLowerCase().replace(/[^a-z]/g, "")];
    return kind && t.length < 20 ? `<span class="as-badge ${kind}">${esc(t)}</span>` : esc(t);
  };
  const isNum = (v) => /^[-+]?[\d.,]+\s?(%|JOD|units|km)?$/i.test(String(v).trim());

  /* ---------- blocks: table, bar chart, confirm card ---------- */
  function tableHtml(b) {
    const head = `<div class="as-title"><span class="as-title-ico">${ICON.table}</span><span class="as-title-text">${esc(b.title)}</span>${b.rows.length ? `<button type="button" data-csv title="Download as CSV (opens in Excel)">${ICON.download}CSV</button>` : ""}</div>`;
    if (!b.rows.length) return `<div class="as-block">${head}<p class="as-empty">No data.</p></div>`;
    const num = b.columns.map((_, i) => b.rows.every((r) => r[i] === "" || isNum(r[i])));
    const th = b.columns.map((c, i) => `<th class="${num[i] ? "n" : ""}">${esc(c)}</th>`).join("");
    const rows = b.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${num[i] ? "n" : ""}">${cellHtml(c)}</td>`).join("")}</tr>`).join("");
    return `<div class="as-block" data-block="table">${head}<div class="as-scroll"><table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  function barsHtml(b) {
    if (!b.items.length) return "";
    const max = Math.max(...b.items.map((i) => i.value), 1);
    const rows = b.items.map((i) => `<div class="as-bar"><span class="as-bar-label" title="${esc(i.label)}">${esc(i.label)}</span>
      <span class="as-bar-track"><i style="width:${i.value > 0 ? Math.max(3, (i.value / max) * 100) : 0}%"></i></span><b>${esc(+i.value.toFixed(2))}${b.unit ? `<small>${esc(b.unit)}</small>` : ""}</b></div>`).join("");
    return `<div class="as-block"><div class="as-title"><span class="as-title-ico">${ICON.chart}</span><span class="as-title-text">${esc(b.title)}</span></div><div class="as-bars">${rows}</div></div>`;
  }

  // A confirm card: the assistant prepared an action, the user decides.
  function actionHtml(b) {
    const rows = (b.lines || []).map((l) => {
      const k = l.indexOf(": ");
      return k > 0 ? `<div><dt>${esc(l.slice(0, k))}</dt><dd>${esc(l.slice(k + 2))}</dd></div>` : `<div><dd class="full">${esc(l)}</dd></div>`;
    }).join("");
    return `<div class="as-block as-action" data-kind="${esc(b.kind)}">
      <div class="as-action-head"><span class="as-action-ico">${ICON.shield}</span><div><small>Needs your confirmation</small><b>${esc(b.title)}</b></div></div>
      <dl>${rows}</dl>
      <div class="as-action-btns"><button type="button" class="as-yes" data-act="yes">${b.kind === "decline" ? "Confirm decline" : "Confirm"}</button><button type="button" class="as-no" data-act="no">Cancel</button></div>
      <p class="as-action-state" hidden></p></div>`;
  }

  // Press "Confirm" / "Cancel" on an action card.
  async function handleAction(card, token, yes) {
    const btns = card.querySelector(".as-action-btns");
    const state = card.querySelector(".as-action-state");
    btns.querySelectorAll("button").forEach((x) => (x.disabled = true));
    if (!yes) {
      btns.hidden = true; state.hidden = false; state.className = "as-action-state"; state.textContent = "Cancelled. Nothing was changed.";
      messages.push({ role: "assistant", content: "The user cancelled the action. Nothing was changed." }); save();
      return;
    }
    try {
      const r = await Api.post("/api/assistant/confirm", { token });
      btns.hidden = true; state.hidden = false; state.className = "as-action-state ok"; state.textContent = "✔ " + r.message;
      messages.push({ role: "assistant", content: r.message }); save();
    } catch (err) {
      btns.hidden = true; state.hidden = false; state.className = "as-action-state bad"; state.textContent = "✖ " + err.message;
    }
  }

  // CSV file (with a BOM so Excel shows Arabic correctly).
  function downloadCsv(block) {
    const cell = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const lines = [block.columns.map(cell).join(",")].concat(block.rows.map((r) => r.map(cell).join(",")));
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (block.title || "report").replace(/[^\w\u0600-\u06FF]+/g, "-").replace(/^-|-$/g, "") + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Print window: the whole answer as a report with a template (use "Save as PDF" in the print dialog).
  // Layout: header (logo + who + date) → summary → charts and tables (numbers right-aligned) → footer.
  const isNumber = (v) => /^[-+]?[\d.,]+\s?(%|JOD|units|km)?$/i.test(String(v).trim());

  function reportTable(b) {
    if (!b.rows.length) return `<p class="empty">No data.</p>`;
    // a column is "numeric" when all its cells are numbers → right-aligned, same width digits
    const num = b.columns.map((_, i) => b.rows.every((r) => r[i] === "" || isNumber(r[i])));
    const head = b.columns.map((c, i) => `<th class="${num[i] ? "n" : ""}">${esc(c)}</th>`).join("");
    const rows = b.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${num[i] ? "n" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("");
    return `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  }

  function reportBars(b) {
    const max = Math.max(...b.items.map((i) => i.value), 1);
    const rows = b.items.map((i) => `<div class="bar"><span class="bl">${esc(i.label)}</span><span class="bt"><i style="width:${Math.max(1, (i.value / max) * 100)}%"></i></span><b>${esc(+i.value.toFixed(2))}</b></div>`).join("");
    return rows;
  }

  function printReport(text, blocks, org) {
    const w = window.open("", "_blank");
    if (!w) { alert("Please allow pop-ups to print the report."); return; }
    const now = new Date();
    const footerName = String(org || "internal").replace(/[^\w .\-\u0600-\u06FF]/g, "");   // safe inside a CSS string
    const sections = blocks.filter((b) => b.type === "table" || b.type === "bars").map((b) =>
      `<section><h2>${esc(b.title)}</h2>${b.type === "table" ? reportTable(b) : reportBars(b)}</section>`).join("");
    const css = `
      @page{size:A4;margin:16mm 14mm 20mm}
      @page{@bottom-right{content:"Page " counter(page) " of " counter(pages);font:9px Arial,sans-serif;color:#8a8b99}}
      @page{@bottom-left{content:"BloodLink · Confidential — for ${footerName} use only";font:9px Arial,sans-serif;color:#8a8b99}}
      *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{margin:0;font:13px/1.55 "Segoe UI",Arial,sans-serif;color:#1b1c28}
      .head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:14px;border-bottom:3px solid #d41d3d}
      .brand{display:flex;align-items:center;gap:11px}
      .logo{width:42px;height:42px;border-radius:12px;background:linear-gradient(135deg,#ef4562,#c91835);display:grid;place-items:center}
      .logo svg{width:22px;height:22px;fill:#fff}
      .brand b{display:block;font-size:22px;line-height:1.1;color:#1b1c28}.brand b em{font-style:normal;color:#d41d3d}
      .brand small{color:#7a7b8d;font-size:11px;letter-spacing:.08em;text-transform:uppercase}
      .meta{display:grid;grid-template-columns:auto auto;gap:2px 12px;font-size:11.5px;text-align:left}
      .meta dt{color:#8a8b99}.meta dd{margin:0;font-weight:600;text-align:left}
      h1{font-size:20px;margin:20px 0 10px}
      .summary{border:1px solid #f0d3d9;border-left:4px solid #d41d3d;background:#fff6f8;border-radius:8px;padding:11px 14px;margin:0 0 6px}
      .summary small{display:block;color:#b5122f;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:10px;margin-bottom:3px}
      section{margin-top:18px;break-inside:avoid}
      h2{font-size:13px;margin:0 0 8px;padding-left:9px;border-left:4px solid #d41d3d;color:#1b1c28}
      table{width:100%;border-collapse:collapse;font-size:12px;direction:ltr}
      thead{display:table-header-group}
      th{background:#f4eef0;color:#5d5e70;text-align:left;font-weight:700;padding:7px 10px;border-bottom:2px solid #e3d5d9;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
      td{padding:6px 10px;border-bottom:1px solid #eee7ea}
      tr{break-inside:avoid}tbody tr:nth-child(even) td{background:#fbf8f9}
      th.n,td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
      .bar{display:grid;grid-template-columns:120px 1fr 64px;align-items:center;gap:10px;padding:3px 0;font-size:12px;direction:ltr;break-inside:avoid}
      .bl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#3b3c4c}
      .bt{height:11px;border-radius:6px;background:#f1e9ec;overflow:hidden}.bt i{display:block;height:100%;border-radius:6px;background:linear-gradient(90deg,#ef4562,#c91835)}
      .bar b{text-align:right;font-variant-numeric:tabular-nums}
      .empty{color:#8a8b99;margin:0}`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>BloodLink report — ${esc(org || "")}</title><style>${css}</style></head><body>
      <div class="head">
        <div class="brand"><div class="logo"><svg viewBox="0 0 24 24"><path d="M12 2C9 6.5 5.5 10 5.5 14.2a6.5 6.5 0 0 0 13 0C18.5 10 15 6.5 12 2z"/></svg></div>
          <div><b>Blood<em>Link</em></b><small>${isAdmin ? "Administration report" : "Hospital report"}</small></div></div>
        <dl class="meta"><dt>Prepared for</dt><dd>${esc(org || user.name || "")}</dd><dt>Requested by</dt><dd>${esc(user.name || "")}</dd>
          <dt>Date</dt><dd>${esc(now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }))} · ${esc(now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))}</dd></dl>
      </div>
      <h1>Data report</h1>
      <div class="summary"><small>Summary</small><div dir="auto">${format(text)}</div></div>
      ${sections}
    </body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
  }

  /* ---------- show messages ---------- */
  // One row = (bot avatar) + bubble. Returns the bubble; bubble._row is the row (to remove it).
  function addBubble(role, text, blocks, org) {
    const row = document.createElement("div");
    row.className = "bl-bot-row " + (role === "user" ? "me" : "bot");
    if (role !== "user") row.insertAdjacentHTML("beforeend", `<span class="bl-bot-mini" aria-hidden="true">${DROP}</span>`);
    const div = document.createElement("div");
    div.className = "bl-bot-msg " + (role === "user" ? "me" : "bot");
    div.dir = "auto";   // Arabic → right to left
    div.innerHTML = format(text);
    div._row = row;
    if (blocks && blocks.length) {
      div.classList.add("has-blocks");
      row.classList.add("wide");
      const wrap = document.createElement("div");
      wrap.className = "as-blocks";
      wrap.innerHTML = blocks.map((b) => (b.type === "table" ? tableHtml(b) : b.type === "action" ? actionHtml(b) : barsHtml(b))).join("");
      // each "CSV" button belongs to the table block in the same position
      const tables = blocks.filter((b) => b.type === "table" && b.rows.length);
      wrap.querySelectorAll("[data-csv]").forEach((btn, i) => btn.addEventListener("click", () => downloadCsv(tables[i])));
      // each action card: Confirm / Cancel
      const actions = blocks.filter((b) => b.type === "action");
      wrap.querySelectorAll(".as-action").forEach((card, i) => card.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-act]");
        if (btn) handleAction(card, actions[i].token, btn.dataset.act === "yes");
      }));
      div.appendChild(wrap);
      if (blocks.some((b) => b.type === "table" || b.type === "bars")) {
        const print = document.createElement("button");
        print.type = "button"; print.className = "as-print"; print.innerHTML = ICON.print + "Print / Save as PDF";
        print.addEventListener("click", () => printReport(text, blocks, org));
        div.appendChild(print);
      }
    }
    row.appendChild(div);
    body.appendChild(row);
    // A long answer (text + tables) starts at its first line; a short message scrolls to the end.
    body.scrollTop = blocks && blocks.length ? Math.max(0, row.offsetTop - 10) : body.scrollHeight;
    return div;
  }

  // The first screen: the beating brand mark, a greeting and quick questions.
  function welcomeHtml() {
    const cards = QUICK.map(([ic, q, hint]) => `<button type="button" class="as-q" data-q="${esc(q)}" dir="auto"><span class="as-q-ico">${ICON[ic]}</span><span><b>${esc(q)}</b><small>${esc(hint)}</small></span></button>`).join("");
    return `<div class="as-welcome">
      <span class="as-welcome-mark">${MASCOT}</span>
      <h3>How can I help${isAdmin ? "" : ", " + esc((user.name || "").split(" ")[0] || "")}?</h3>
      <p class="ar" dir="rtl">كيف أقدر أساعدك؟</p>
      <p>${isAdmin ? "I read the whole BloodLink data: users, institutions, payments, requests and reports." : "I read your hospital's data: stock, appointments, requests, donations, halls and ads. I can also approve or decline appointments, after your Confirm."}</p>
      <div class="as-quick">${cards}</div></div>`;
  }

  function renderAll() {
    body.innerHTML = "";
    if (!messages.length) { body.innerHTML = welcomeHtml(); return; }
    messages.forEach((m) => addBubble(m.role, m.content));
  }

  /* ---------- ask the server ---------- */
  async function ask(question) {
    if (busy || !question.trim()) return;
    busy = true; sendBtn.disabled = true; root.classList.add("thinking");
    if (!messages.length) body.innerHTML = "";   // remove the welcome screen
    messages.push({ role: "user", content: question.trim() });
    addBubble("user", question.trim());

    const bubble = addBubble("assistant", "");
    bubble.classList.add("thinking");
    bubble.innerHTML = `<span class="as-think"><svg viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="${ECG}"/><path class="run" d="${ECG}"/></svg><small>Reading your data…</small></span>`;

    try {
      const data = await Api.post("/api/assistant", { messages });
      bubble._row.remove();
      addBubble("assistant", data.reply, data.blocks, data.org);
      messages.push({ role: "assistant", content: data.reply });
      save();
    } catch (err) {
      bubble.classList.remove("thinking");
      bubble.classList.add("error");
      bubble.textContent = err.message;
      messages.pop();   // forget the question that failed
    } finally {
      busy = false; sendBtn.disabled = false; root.classList.remove("thinking"); input.focus();
    }
  }

  /* ---------- events ---------- */
  const setOpen = (open) => {
    panel.hidden = !open;
    root.classList.toggle("open", open);
    if (open) { renderAll(); setTimeout(() => input.focus(), 50); }
  };
  root.querySelector(".bl-bot-fab").addEventListener("click", () => setOpen(panel.hidden));
  root.querySelector("[data-bot-close]").addEventListener("click", () => setOpen(false));
  root.querySelector("[data-bot-clear]").addEventListener("click", () => { messages = []; save(); renderAll(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const q = input.value; input.value = ""; ask(q); });
  body.addEventListener("click", (e) => { const b = e.target.closest(".as-q"); if (b) ask(b.dataset.q); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
})();

/* =====================================================================
   BloodLink Data Assistant — the round button inside the Hospital and Admin dashboards.
   Add to a page (after api.js):
     <link rel="stylesheet" href="/css/assistant.css">
     <script src="/js/assistant.js" defer></script>

   Questions go to POST /api/assistant (Controllers/AssistantController.cs).
   The answer is { reply, blocks }:
     reply  = the text written by the AI model
     blocks = tables and bar charts made by the server from the database
   Every table can be downloaded as a CSV file (opens in Excel) and the whole answer can be
   printed / saved as PDF (a report template: header, summary, tables, charts, footer).
   A hospital can also ask for actions ("approve Ahmad's appointment at 10"). The server answers with an
   "action" block = a Confirm card. Nothing changes until the user presses Confirm (POST /api/assistant/confirm).
   ===================================================================== */
(function () {
  // Only for signed-in hospital and admin users.
  const user = window.Api && Api.getUser ? Api.getUser() : null;
  if (!user || (user.role !== "Hospital" && user.role !== "Admin")) return;
  const isAdmin = user.role === "Admin";

  const STORE_KEY = "bloodlinkAssistantChat";
  const SUGGESTIONS = isAdmin
    ? ["What is waiting for me today?", "Monthly report", "Payments summary", "Which blood types have a shortage?", "Any suspicious activity?"]
    : ["How much blood do I have?", "Who has an appointment today?", "Which blood type is running low?", "Appointments report", "Nearest available O- donors"];
  const WELCOME = isAdmin
    ? "Hi! I can read the whole BloodLink data: users, institutions, payments, requests and reports. Ask me or choose a question below. أهلاً! اسألني عن بيانات الموقع."
    : "Hi! I can read your hospital's data: stock, appointments, requests, donations, halls and ads. Ask me or choose a question below. أهلاً! اسألني عن بيانات مستشفاك.";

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
        <span class="bl-bot-avatar" aria-hidden="true">📊</span>
        <div><b>BloodLink Assistant</b><small>${isAdmin ? "Admin" : "Hospital"} data &amp; reports</small></div>
        <button class="bl-bot-icon-btn" type="button" data-bot-clear title="New chat" aria-label="New chat">↺</button>
        <button class="bl-bot-icon-btn" type="button" data-bot-close aria-label="Close">×</button>
      </header>
      <div class="bl-bot-body" aria-live="polite"></div>
      <div class="bl-bot-suggest"></div>
      <form class="bl-bot-form">
        <input type="text" maxlength="500" placeholder="Ask about your data… / اسأل عن بياناتك…" aria-label="Your question" dir="auto" autocomplete="off">
        <button type="submit" aria-label="Send">➤</button>
      </form>
      <p class="bl-bot-note">${isAdmin ? "Read-only. Numbers come from the database." : "Numbers come from the database. Changes need your Confirm."}</p>
    </section>
    <button class="bl-bot-fab" type="button" aria-label="Open BloodLink data assistant">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>
    </button>`;
  document.body.appendChild(root);

  const panel = root.querySelector(".bl-bot-panel");
  const body = root.querySelector(".bl-bot-body");
  const suggest = root.querySelector(".bl-bot-suggest");
  const form = root.querySelector(".bl-bot-form");
  const input = form.querySelector("input");
  const sendBtn = form.querySelector("button");

  /* ---------- small helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const format = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");

  /* ---------- blocks: table and bar chart ---------- */
  function tableHtml(b) {
    if (!b.rows.length) return `<div class="as-block"><div class="as-title">${esc(b.title)}</div><p class="as-empty">No data.</p></div>`;
    const head = b.columns.map((c) => `<th>${esc(c)}</th>`).join("");
    const rows = b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
    return `<div class="as-block" data-block="table"><div class="as-title"><span>${esc(b.title)}</span><button type="button" data-csv title="Download as CSV (Excel)">⬇ CSV</button></div>
      <div class="as-scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  function barsHtml(b) {
    if (!b.items.length) return "";
    const max = Math.max(...b.items.map((i) => i.value), 1);
    const rows = b.items.map((i) => `<div class="as-bar"><span class="as-bar-label" title="${esc(i.label)}">${esc(i.label)}</span>
      <span class="as-bar-track"><i style="width:${Math.max(2, (i.value / max) * 100)}%"></i></span><b>${esc(+i.value.toFixed(2))}</b></div>`).join("");
    return `<div class="as-block"><div class="as-title">${esc(b.title)}</div>${rows}</div>`;
  }

  // A confirm card: the assistant prepared an action, the user decides.
  function actionHtml(b) {
    const lines = (b.lines || []).map((l) => `<li>${esc(l)}</li>`).join("");
    return `<div class="as-block as-action" data-kind="${esc(b.kind)}"><div class="as-title"><span>${esc(b.title)}</span></div>
      <ul>${lines}</ul>
      <div class="as-action-btns"><button type="button" class="as-yes" data-act="yes">${b.kind === "decline" ? "✓ Confirm decline" : "✓ Confirm"}</button><button type="button" class="as-no" data-act="no">Cancel</button></div>
      <p class="as-action-state" hidden></p></div>`;
  }

  // Press "Confirm" / "Cancel" on an action card.
  async function handleAction(card, token, yes) {
    const btns = card.querySelector(".as-action-btns");
    const state = card.querySelector(".as-action-state");
    btns.querySelectorAll("button").forEach((x) => (x.disabled = true));
    if (!yes) {
      btns.hidden = true; state.hidden = false; state.textContent = "Cancelled. Nothing was changed.";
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
  function addBubble(role, text, blocks, org) {
    const div = document.createElement("div");
    div.className = "bl-bot-msg " + (role === "user" ? "me" : "bot");
    div.dir = "auto";   // Arabic → right to left
    div.innerHTML = format(text);
    if (blocks && blocks.length) {
      div.classList.add("has-blocks");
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
        print.type = "button"; print.className = "as-print"; print.textContent = "🖨 Print / Save as PDF";
        print.addEventListener("click", () => printReport(text, blocks, org));
        div.appendChild(print);
      }
    }
    body.appendChild(div);
    // A long answer (text + tables) starts at its first line; a short message scrolls to the end.
    body.scrollTop = blocks && blocks.length ? Math.max(0, div.offsetTop - 10) : body.scrollHeight;
    return div;
  }

  function renderAll() {
    body.innerHTML = "";
    addBubble("assistant", WELCOME);
    messages.forEach((m) => addBubble(m.role, m.content));
    suggest.innerHTML = messages.length ? "" : SUGGESTIONS.map((q) => `<button type="button" dir="auto">${esc(q)}</button>`).join("");
  }

  /* ---------- ask the server ---------- */
  async function ask(question) {
    if (busy || !question.trim()) return;
    busy = true; sendBtn.disabled = true; suggest.innerHTML = "";
    messages.push({ role: "user", content: question.trim() });
    addBubble("user", question.trim());

    const bubble = addBubble("assistant", "");
    bubble.innerHTML = '<span class="bl-bot-typing"><i></i><i></i><i></i></span> <small class="as-wait">Reading your data…</small>';

    try {
      const data = await Api.post("/api/assistant", { messages });
      bubble.remove();
      addBubble("assistant", data.reply, data.blocks, data.org);
      messages.push({ role: "assistant", content: data.reply });
      save();
    } catch (err) {
      bubble.classList.add("error");
      bubble.textContent = err.message;
      messages.pop();   // forget the question that failed
    } finally {
      busy = false; sendBtn.disabled = false; input.focus();
    }
  }

  /* ---------- events ---------- */
  root.querySelector(".bl-bot-fab").addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    root.classList.toggle("open", !panel.hidden);
    if (!panel.hidden) { renderAll(); setTimeout(() => input.focus(), 50); }
  });
  root.querySelector("[data-bot-close]").addEventListener("click", () => { panel.hidden = true; root.classList.remove("open"); });
  root.querySelector("[data-bot-clear]").addEventListener("click", () => { messages = []; save(); renderAll(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const q = input.value; input.value = ""; ask(q); });
  suggest.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) ask(b.textContent); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { panel.hidden = true; root.classList.remove("open"); } });
})();

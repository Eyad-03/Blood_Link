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
   printed / saved as PDF.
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
      <p class="bl-bot-note">Read-only. Numbers come from the database.</p>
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

  // Print window: the whole answer as a clean report (use "Save as PDF" in the print dialog).
  function printReport(text, blocks) {
    const w = window.open("", "_blank");
    if (!w) { alert("Please allow pop-ups to print the report."); return; }
    const parts = blocks.map((b) => b.type === "table"
      ? `<h2>${esc(b.title)}</h2><table><thead><tr>${b.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
      : `<h2>${esc(b.title)}</h2>${b.items.map((i) => `<div class="bar"><span>${esc(i.label)}</span><i style="width:${Math.max(2, i.value / Math.max(...b.items.map((x) => x.value), 1) * 60)}%"></i> ${esc(+i.value.toFixed(2))}</div>`).join("")}`).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>BloodLink report</title><style>
      body{font:14px/1.5 Arial,sans-serif;color:#1b1c28;padding:28px}h1{color:#d41d3d;margin:0 0 4px}small{color:#777}
      h2{font-size:15px;margin:22px 0 8px}table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{border:1px solid #ddd;padding:6px 9px;text-align:left}th{background:#f6f2f4}
      .bar{display:flex;align-items:center;gap:8px;margin:3px 0}.bar span{width:150px}.bar i{display:inline-block;height:12px;background:#d41d3d;border-radius:4px}
    </style></head><body><h1>BloodLink report</h1><small>${esc(user.name || "")} · ${new Date().toLocaleString()}</small>
    <p dir="auto">${format(text)}</p>${parts}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  /* ---------- show messages ---------- */
  function addBubble(role, text, blocks) {
    const div = document.createElement("div");
    div.className = "bl-bot-msg " + (role === "user" ? "me" : "bot");
    div.dir = "auto";   // Arabic → right to left
    div.innerHTML = format(text);
    if (blocks && blocks.length) {
      div.classList.add("has-blocks");
      const wrap = document.createElement("div");
      wrap.className = "as-blocks";
      wrap.innerHTML = blocks.map((b) => (b.type === "table" ? tableHtml(b) : barsHtml(b))).join("");
      // each "CSV" button belongs to the table block in the same position
      const tables = blocks.filter((b) => b.type === "table" && b.rows.length);
      wrap.querySelectorAll("[data-csv]").forEach((btn, i) => btn.addEventListener("click", () => downloadCsv(tables[i])));
      div.appendChild(wrap);
      const print = document.createElement("button");
      print.type = "button"; print.className = "as-print"; print.textContent = "🖨 Print / Save as PDF";
      print.addEventListener("click", () => printReport(text, blocks));
      div.appendChild(print);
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
      addBubble("assistant", data.reply, data.blocks);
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

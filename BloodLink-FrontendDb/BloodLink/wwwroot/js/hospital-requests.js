/* =====================================================================
   Hospital dashboard — "Blood requests" section (#blood-requests)
   A hospital that is short of blood asks the other hospitals for it.

     GET  /api/hospital/blood-requests              stock + requests I can help + my requests
     POST /api/hospital/blood-requests              ask for blood
     PUT  /api/hospital/blood-requests/{id}/cancel  cancel my request
     POST /api/hospital/blood-requests/{id}/help    send units to another hospital
     PUT  /api/hospital/blood-helps/{id}            sent | received | cancel
     GET/POST /api/hospital/blood-helps/{id}/messages   chat

   Server side: Controllers/HospitalRequestsController.cs
   ===================================================================== */
(function () {
  const byId = (id) => document.getElementById(id);
  if (!byId("blood-requests")) return;

  const PAGE_SIZE = 5;
  const REFRESH_MS = 30 * 1000;   // check for new requests every 30 seconds
  const PRIORITIES = {            // label + Arabic label + the deadline we suggest (hours from now)
    Normal: { ar: "عادي", hours: 72 },
    High: { ar: "مستعجل", hours: 24 },
    Urgent: { ar: "عاجل", hours: 6 }
  };
  const STATUS = { Open: `<span data-ar="مفتوح">Open</span>`, Completed: "Completed", Cancelled: "Cancelled", Expired: "Deadline passed" };

  let data = { stock: [], incoming: [], mine: [] };
  let tab = "incoming";     // incoming = requests of other hospitals, mine = my requests
  let page = 1;
  let openRequest = null;   // id of the request in the "follow" window
  let openChat = null;      // id of the help whose chat is open
  let helpRequest = null;   // the request in the "help" window

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const units = (n) => `${n} unit${n === 1 ? "" : "s"}`;
  const drop = (text, color = "") => `<span class="hr-drop ${color}"><svg viewBox="0 0 40 50" aria-hidden="true"><path d="M20 2S3 20 3 32a17 17 0 0034 0C37 20 20 2 20 2z"/></svg><b>${esc(text)}</b></span>`;
  const distance = (km) => (km === null ? "" : km === 0 ? "Same city" : `${km} km away`);
  const priorityTag = (p) => (p === "Normal" ? "" : `<em class="hr-tag ${p}" data-ar="${PRIORITIES[p].ar}">${p === "High" ? "High" : "Urgent"}</em>`);

  // "Today, 6:00 PM" / "Tomorrow, 9:30 AM" / "26 Dec, 6:00 PM"
  function when(iso) {
    const d = new Date(iso), day = new Date();
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === day.toDateString()) return `Today, ${time}`;
    day.setDate(day.getDate() + 1);
    if (d.toDateString() === day.toDateString()) return `Tomorrow, ${time}`;
    return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
  }

  // An open window covers the page, so the message is shown inside the window.
  const placeToast = () => (document.querySelector("dialog[open]") || document.body).append(byId("toast"));
  function notify(message) { placeToast(); toast(message); }
  document.querySelectorAll(".hr-dialog").forEach((d) => d.addEventListener("close", placeToast));

  /* ---------- Load ---------- */
  async function load() {
    try {
      const fresh = await Api.get("/api/hospital/blood-requests");
      if (JSON.stringify(fresh) === JSON.stringify(data)) return;   // nothing new
      data = fresh;
      render();
      if (openRequest) renderFollow();
      hospitalNotifications.refresh();
    } catch (err) { if (!data.stock.length) notify(err.message); }
  }

  // Sends one action to the server, then loads the page data again.
  async function send(button, action, message) {
    button.disabled = true;
    try {
      await action();
      await load();
      if (message) notify(message);
      return true;
    } catch (err) {
      notify(err.message);
      load();
      return false;
    } finally { button.disabled = false; }
  }

  /* ---------- The page ---------- */
  const myHelp = (r) => r.helps[0];   // for a request of another hospital the server sends only MY help
  const spareOf = (type) => data.stock.find((s) => s.type === type)?.spare ?? 0;
  const canHelp = (r) => !myHelp(r) && r.left > 0 && spareOf(r.type) > 0;
  const waitingForMe = () => data.incoming.filter((r) => canHelp(r) || myHelp(r)?.status === "Accepted").length;

  function render() {
    // My stock (the same limits as Overview: under 8 = critical, under 15 = low)
    byId("hrStock").innerHTML = BLOOD_TYPES.map((type) => data.stock.find((s) => s.type === type)).map((s) => {
      const state = s.units < 8 ? "critical" : s.units < 15 ? "low" : "enough";
      return `<div class="${state}"><b>${s.type}</b><strong>${s.units}</strong><small>${{ critical: "Critical", low: "Low", enough: "Enough" }[state]}</small></div>`;
    }).join("");

    // The red alert: my lowest type that I did not ask for yet
    const asked = data.mine.filter((r) => r.status === "Open").map((r) => r.type);
    const lowest = data.stock.filter((s) => s.units < 15 && !asked.includes(s.type)).sort((a, b) => a.units - b.units)[0];
    byId("hrNeed").hidden = !lowest;
    if (lowest) byId("hrNeed").innerHTML = `${drop(lowest.type, "white")}
      <div><h2>You have only ${units(lowest.units)} of ${lowest.type}</h2><p>Send a request. It reaches every verified hospital, the nearest first.</p></div>
      <button type="button" data-hr-new="${lowest.type}">Request ${lowest.type}</button>`;

    const badge = waitingForMe();
    byId("navBloodRequests").textContent = badge;
    byId("navBloodRequests").hidden = !badge;

    byId("hrIncomingCount").textContent = data.incoming.length;
    byId("hrMineCount").textContent = data.mine.length;
    byId("hrSort").hidden = tab !== "incoming";
    document.querySelectorAll("[data-hr-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.hrTab === tab));

    // The list, 5 requests on each page
    const all = data[tab], pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    page = Math.min(page, pages);
    const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    byId("hrList").innerHTML = rows.map(tab === "mine" ? mineRow : incomingRow).join("") || (tab === "mine"
      ? `<div class="hr-empty"><b>You have no requests yet</b>Press “Request blood” when a blood type is low.</div>`
      : `<div class="hr-empty"><b>No hospital needs blood now</b>New requests appear here.</div>`);
    byId("hrPages").hidden = pages === 1;
    byId("hrPageText").textContent = `Page ${page} of ${pages}`;
    byId("hrPrev").disabled = page === 1;
    byId("hrNext").disabled = page === pages;
  }

  // Green = received, yellow = on the way, grey = accepted but not sent yet
  function bar(r) {
    const part = (status, name) => {
      const sum = r.helps.filter((h) => h.status === status).reduce((n, h) => n + h.units, 0);
      return sum ? `<i class="${name}" style="width:${sum / r.units * 100}%"></i>` : "";
    };
    return `<span class="hr-bar">${part("Received", "")}${part("OnTheWay", "way")}${part("Accepted", "wait")}</span>`;
  }

  function incomingRow(r) {
    const help = myHelp(r), urgent = r.priority === "Urgent" && !help;
    const spare = spareOf(r.type), stock = data.stock.find((s) => s.type === r.type)?.units ?? 0;
    const covered = r.units - r.left;

    let button = `<button class="${urgent ? "primary-button" : "secondary-button"}" type="button" data-hr-help="${r.id}">Help them</button>`;
    if (!help && !spare) button = `<button class="secondary-button" type="button" disabled>Not possible</button>`;
    if (help) button = `<button class="${help.status === "Accepted" ? "primary-button" : "secondary-button"}" type="button" data-hr-open="${r.id}">${help.status === "Accepted" ? "Send blood" : "Details"}</button>`;

    return `<article class="hr-row ${urgent ? "urgent" : ""} ${help?.status === "Received" ? "closed" : ""}">
      ${drop(r.type, help?.status === "Received" ? "green" : "")}
      <div class="hr-name"><b><span>${esc(r.hospital)}</span>${priorityTag(r.priority)}${newTag(help?.unread)}</b><small><span>${esc(r.city)}</span>${r.km ? ` · <span>${distance(r.km)}</span>` : ""}</small></div>
      <div class="hr-left">${help
        ? `<b>You help with ${units(help.units)}</b><small>${{ Accepted: "Waiting for you to send", OnTheWay: "On the way", Received: "Received" }[help.status]}</small>`
        : `<b>${r.left} of ${units(r.units)} left</b><span class="hr-bar"><i style="width:${covered / r.units * 100}%"></i></span>`}</div>
      <div class="hr-when"><b>${when(r.needBy)}</b><small>Deadline</small></div>
      <div class="hr-have"><b>${stock}</b><small>${help || spare ? "in your stock" : "Your stock is too low"}</small></div>
      ${button}
    </article>`;
  }

  function mineRow(r) {
    const unread = r.helps.reduce((n, h) => n + h.unread, 0), open = r.status === "Open";
    return `<article class="hr-row ${open ? "" : "closed"}">
      ${drop(r.type, r.status === "Completed" ? "green" : "")}
      <div class="hr-name"><b><span>${units(r.units)} of ${r.type}</span>${priorityTag(r.priority)}${newTag(unread)}</b><small>Request #${r.id}</small></div>
      <div class="hr-left"><b>${r.left ? `${r.left} of ${units(r.units)} left` : "Fully covered"}</b>${bar(r)}</div>
      <div class="hr-when"><b>${when(r.needBy)}</b><small>Deadline</small></div>
      <div class="hr-have"><b>${STATUS[r.status]}</b><small>Status</small></div>
      <button class="${r.helps.some((h) => h.status === "OnTheWay") ? "primary-button" : "secondary-button"}" type="button" data-hr-open="${r.id}">Follow</button>
    </article>`;
  }

  const newTag = (count) => (count ? `<em class="hr-tag new">${count} new message${count === 1 ? "" : "s"}</em>` : "");

  /* ---------- Window 1: ask for blood ---------- */
  const form = byId("hrForm");
  let deadlineChanged = false;   // true after the user picks their own deadline

  // Date → the text that <input type="datetime-local"> understands (local time)
  const inputTime = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  function suggestDeadline() {
    if (deadlineChanged) return;
    const d = new Date(Date.now() + PRIORITIES[form.elements.priority.value].hours * 3600000);
    d.setMinutes(0);
    form.elements.needBy.value = inputTime(d);
  }

  function openForm(type) {
    form.reset();
    deadlineChanged = false;
    form.elements.type.value = type;
    form.elements.needBy.min = inputTime(new Date());
    suggestDeadline();
    showHelpers();
    byId("hrFormDialog").showModal();
  }

  // "3 hospitals can help…" under the form
  async function showHelpers() {
    const type = form.elements.type.value, hint = byId("hrHint");
    byId("hrFormDrop").innerHTML = drop(type);
    hint.hidden = true;
    try {
      const h = await Api.get("/api/hospital/blood-requests/helpers?type=" + encodeURIComponent(type));
      if (type !== form.elements.type.value) return;   // the user already chose another type
      hint.className = "hr-hint" + (h.count ? "" : " none");
      hint.innerHTML = !h.count ? `<span>No hospital has extra ${type} now. You can still send the request.</span>`
        : `<span>${h.count} hospital${h.count === 1 ? "" : "s"} can help with ${type} now.</span> <span>The nearest: <span>${esc(h.nearest)}</span>${h.km ? ` · <span>${distance(h.km)}</span>` : ""}</span>`;
      hint.hidden = false;
    } catch { /* the hint is only extra information */ }
  }

  form.addEventListener("change", (e) => {
    if (e.target.name === "type") showHelpers();
    if (e.target.name === "priority") suggestDeadline();
    if (e.target.name === "needBy") deadlineChanged = true;
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = form.elements, needBy = new Date(f.needBy.value);
    if (!(needBy > new Date())) { notify("The deadline must be in the future."); return; }
    const ok = await send(byId("hrSend"), () => Api.post("/api/hospital/blood-requests", {
      type: f.type.value, units: Number(f.units.value), priority: f.priority.value, needBy: needBy.toISOString(), note: f.note.value.trim()
    }), "Your request was sent to all verified hospitals.");
    if (ok) { byId("hrFormDialog").close(); showTab("mine"); }
  });

  /* ---------- Window 2: help another hospital ---------- */
  function openHelp(id) {
    const r = helpRequest = data.incoming.find((x) => x.id === id);
    if (!r) return;
    const max = Math.min(r.left, spareOf(r.type));
    byId("hrHelpBody").innerHTML = `
      <div class="hr-top">${drop(r.type)}<div><h2 id="hrHelpTitle">${esc(r.hospital)}</h2><small>Needs ${units(r.left)} of ${r.type} · ${when(r.needBy)}</small></div></div>
      <form id="hrHelpForm"><div class="hr-body">
        ${r.note ? `<p class="hr-note" dir="auto" translate="no">${esc(r.note)}</p>` : ""}
        <label><span>How many units can you send?</span><span class="hr-step"><button type="button" data-hr-step="-1" aria-label="Less">−</button><input type="number" name="units" min="1" max="${max}" value="${max}" required aria-label="Units"><button type="button" data-hr-step="1" aria-label="More">+</button></span></label>
        <p class="hr-hint">You can send up to ${units(max)}. Your stock stays at 15 or more.</p>
      </div>
      <div class="hr-foot"><button class="secondary-button" type="button" data-hr-close>Cancel</button><button class="primary-button">Confirm</button></div></form>`;
    byId("hrHelpDialog").showModal();
  }

  byId("hrHelpDialog").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = helpRequest, amount = Number(e.target.elements.units.value);
    const ok = await send(e.submitter || e.target.querySelector(".primary-button"), () => Api.post(`/api/hospital/blood-requests/${r.id}/help`, { units: amount }));
    if (!ok) return;
    byId("hrHelpDialog").close();
    openFollow(r.id);
    notify("Thank you. Press “Mark as sent” when the blood leaves your hospital.");
  });

  /* ---------- Window 3: follow a request (for both hospitals) ---------- */
  const findRequest = (id) => [...data.mine, ...data.incoming].find((r) => r.id === id);

  function openFollow(id) {
    openRequest = id;
    openChat = null;
    renderFollow();
    if (!byId("hrFollowDialog").open) byId("hrFollowDialog").showModal();
  }

  function renderFollow() {
    const r = findRequest(openRequest);
    if (!r) { byId("hrFollowDialog").close(); return; }
    const mine = data.mine.includes(r);
    const sum = (status) => r.helps.filter((h) => h.status === status).reduce((n, h) => n + h.units, 0);
    const draft = byId("hrFollowBody").querySelector("[data-hr-chat] input")?.value || "";   // keep the message the user is writing

    byId("hrFollowBody").innerHTML = `
      <div class="hr-top">${drop(r.type)}<div><h2 id="hrFollowTitle"><span>${units(r.units)} of ${r.type}</span></h2><small><span>Request #${r.id}</span> · <span>Deadline</span>: <span>${when(r.needBy)}</span></small></div>${mine ? `<em class="hr-tag">${r.status === "Open" && !r.left ? "Fully covered" : STATUS[r.status]}</em>` : ""}
        <button class="checkout-close" type="button" data-hr-close aria-label="Close">×</button></div>
      <div class="hr-body">
        ${r.note ? `<p class="hr-note" dir="auto" translate="no">${esc(r.note)}</p>` : ""}
        ${mine ? `<div class="hr-sum"><b>${r.left ? `${r.left} of ${units(r.units)} left` : "The whole request is covered"}</b>${bar(r)}
          <div class="hr-key"><span style="--c:#13895f">${sum("Received")} received</span><span style="--c:#efb04a">${sum("OnTheWay")} on the way</span><span style="--c:#c9c5d3">${sum("Accepted")} not sent yet</span></div></div>` : ""}
        ${r.helps.map((h) => helpBox(h, mine)).join("") || `<div class="hr-empty"><b>Waiting for the hospitals</b>You get a notification when a hospital helps.</div>`}
      </div>
      ${mine && r.status === "Open" && !r.helps.some((h) => h.status === "OnTheWay") ? `<div class="hr-foot"><button class="secondary-button" type="button" data-hr-cancel="${r.id}">Cancel the request</button></div>` : ""}`;

    if (openChat) loadChat(draft);
  }

  // One hospital that helps: its three steps, the next button and the chat
  function helpBox(h, mine) {
    const done = { Accepted: 1, OnTheWay: 2, Received: 3 }[h.status];
    const steps = [["Accepted", h.acceptedAt], ["On the way", h.sentAt], ["Received", h.receivedAt]];

    let next = "";
    if (mine && h.status === "OnTheWay") next = `<button class="primary-button" type="button" data-hr-step-to="received" data-id="${h.id}">Confirm receipt</button>`;
    if (!mine && h.status === "Accepted") next = `<button class="secondary-button" type="button" data-hr-step-to="cancel" data-id="${h.id}">I can't help</button><button class="primary-button" type="button" data-hr-step-to="sent" data-id="${h.id}">Mark as sent</button>`;
    if (h.status === "Received") next = `<em>${mine ? "Added to your stock" : "Thank you for helping"}</em>`;

    return `<section class="hr-help ${h.status}">
      <header>${drop(h.units, { Accepted: "", OnTheWay: "amber", Received: "green" }[h.status])}<div><b>${esc(h.hospital)}</b><small><span>${units(h.units)}</span>${h.km ? ` · <span>${distance(h.km)}</span>` : ""}</small></div>
        <button class="secondary-button" type="button" data-hr-chat-open="${h.id}" aria-expanded="${openChat === h.id}"><span>Chat</span>${h.unread ? ` <em class="hr-tag new">${h.unread}</em>` : ""}</button>${next}</header>
      <ol class="hr-steps">${steps.map(([name, at], i) => `<li class="${i < done ? "done" : ""}"><i>${i < done ? "✓" : i + 1}</i><span>${name}</span><small>${at ? when(at) : ""}</small></li>`).join("")}</ol>
      ${openChat === h.id ? `<div class="hr-chat"><ul aria-live="polite"></ul><form data-hr-chat><input type="text" maxlength="500" placeholder="Write a message…" aria-label="Message" dir="auto" required><button class="primary-button">Send</button></form></div>` : ""}
    </section>`;
  }

  // Opening the chat also marks the messages as read (on the server).
  async function loadChat(draft = "") {
    const box = byId("hrFollowBody").querySelector(".hr-chat"), id = openChat;
    if (!box) return;
    const input = box.querySelector("input");
    if (draft) { input.value = draft; input.focus(); }
    try {
      const messages = await Api.get(`/api/hospital/blood-helps/${id}/messages`);
      if (!box.isConnected) return;
      const list = box.querySelector("ul");
      list.innerHTML = messages.map((m) => `<li class="${m.mine ? "mine" : ""}"><span translate="no">${esc(m.text)}</span><small>${when(m.at)}</small></li>`).join("") || `<li class="empty">No messages yet</li>`;
      list.scrollTop = list.scrollHeight;
    } catch (err) { notify(err.message); }
  }

  byId("hrFollowDialog").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = e.target.querySelector("input"), text = input.value.trim(), button = e.target.querySelector("button");
    if (!text) return;
    button.disabled = true;
    try {
      await Api.post(`/api/hospital/blood-helps/${openChat}/messages`, { text });
      input.value = "";
      await loadChat();
    } catch (err) { notify(err.message); }
    button.disabled = false;
    input.focus();
  });
  byId("hrFollowDialog").addEventListener("close", () => { openRequest = openChat = null; load(); });

  const QUESTIONS = {
    sent: ["Did the blood leave your hospital?", "Marked as sent. The other hospital was notified."],
    received: ["Did you receive the blood? It will be added to your stock.", "Received. Your stock was updated."],
    cancel: ["Stop helping with this request?", "You are no longer helping with this request."]
  };

  async function nextStep(button) {
    const action = button.dataset.hrStepTo, [question, message] = QUESTIONS[action];
    if (!confirm(question)) return;
    const ok = await send(button, () => Api.put(`/api/hospital/blood-helps/${button.dataset.id}`, { action }), message);
    if (ok && action === "received") loadDashboard();   // the stock changed: update Overview too
  }

  /* ---------- Clicks ---------- */
  function showTab(name) { tab = name; page = 1; render(); }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.hrNew !== undefined) openForm(d.hrNew || "O+");
    else if (d.hrTab) showTab(d.hrTab);
    else if (d.hrHelp) openHelp(Number(d.hrHelp));
    else if (d.hrOpen) openFollow(Number(d.hrOpen));
    else if (d.hrClose !== undefined) b.closest("dialog").close();
    else if (d.hrStepTo) nextStep(b);
    else if (d.hrChatOpen) { openChat = openChat === Number(d.hrChatOpen) ? null : Number(d.hrChatOpen); renderFollow(); }
    else if (d.hrCancel) { if (confirm("Cancel this blood request?")) send(b, () => Api.put(`/api/hospital/blood-requests/${d.hrCancel}/cancel`), "Your request was cancelled."); }
    else if (d.hrStep) {   // − and + next to the number of units
      const input = b.parentElement.querySelector("input"), value = (Number(input.value) || 0) + Number(d.hrStep);
      input.value = Math.min(Number(input.max), Math.max(1, value));
    }
  });
  byId("hrPrev").addEventListener("click", () => { page--; render(); });
  byId("hrNext").addEventListener("click", () => { page++; render(); });

  /* ---------- Used by hospital.js ---------- */
  // Called once, after BloodLink approved this hospital.
  window.startBloodRequests = function () {
    load();
    setInterval(() => { if (!document.hidden) load(); if (openChat && !document.hidden) loadChat(); }, REFRESH_MS);
  };
  window.renderBloodRequests = load;

  // Lines for the bell. The id changes with the state, so each step is a new notification.
  window.bloodRequestNotifications = function () {
    const list = [];
    const go = (id, name) => () => { navigate("blood-requests"); showTab(name); if (id) openFollow(id); };
    data.incoming.filter(canHelp).forEach((r) => list.push({
      id: `blood-${r.id}`, icon: "🩸", tone: r.priority === "Urgent" ? "red" : "amber", time: r.createdAt,
      title: `${r.hospital} needs ${r.type}`, text: `${r.left} of ${units(r.units)} left`, onClick: go(null, "incoming")
    }));
    data.mine.forEach((r) => r.helps.forEach((h) => {
      if (h.status === "Accepted") list.push({ id: `help-${h.id}-a`, icon: "✓", tone: "green", time: h.acceptedAt, title: `${h.hospital} will help you`, text: `${units(h.units)} of ${r.type}`, onClick: go(r.id, "mine") });
      if (h.status === "OnTheWay") list.push({ id: `help-${h.id}-w`, icon: "🚚", tone: "amber", time: h.sentAt, title: `Blood is on the way from ${h.hospital}`, text: `${units(h.units)} of ${r.type}`, onClick: go(r.id, "mine") });
    }));
    data.incoming.forEach((r) => {
      const h = myHelp(r);
      if (h?.status === "Received") list.push({ id: `help-${h.id}-r`, icon: "✓", tone: "green", time: h.receivedAt, title: `${r.hospital} received your blood`, text: `${units(h.units)} of ${r.type}`, onClick: go(r.id, "incoming") });
    });
    [["mine", data.mine], ["incoming", data.incoming]].forEach(([name, requests]) => requests.forEach((r) => r.helps.filter((h) => h.unread).forEach((h) => list.push({
      id: `help-${h.id}-m${h.unread}`, icon: "💬", tone: "blue", title: `New message from ${h.hospital}`, text: `${units(h.units)} of ${r.type}`, onClick: go(r.id, name)
    }))));
    return list;
  };
})();

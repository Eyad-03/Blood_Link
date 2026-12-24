/* =====================================================================
   BloodLink — the blood requests page of the hospital
   The lists, the windows and the buttons are normal MVC (HospitalRequestsController.cs).
   JavaScript is only for:
     1. the − and + buttons of the units
     2. the form "New blood request": deadline and "how many hospitals can help"
     3. the chat, so a new message appears without loading the page again
   ===================================================================== */
(function () {
  // ---------- 1. The − and + buttons ----------
  document.querySelectorAll("[data-step]").forEach((button) => button.addEventListener("click", () => {
    const input = button.parentElement.querySelector("input");
    const value = Number(input.value || 0) + Number(button.dataset.step);
    input.value = Math.min(Number(input.max), Math.max(Number(input.min), value));   // stay between min and max
  }));

  // ---------- 2. New blood request ----------
  const dialog = document.getElementById("newRequest");
  const form = dialog.querySelector("form");
  const deadline = form.elements["NewRequest.NeedBy"];
  const chosen = (name) => form.querySelector(`[name="NewRequest.${name}"]:checked`);

  // Urgent = in 6 hours, High = tomorrow, Normal = in 3 days. The user can change it.
  function suggestDeadline() {
    const date = new Date(Date.now() + chosen("Priority").dataset.hours * 3600000);
    date.setMinutes(0, 0, 0);
    date.setMinutes(-date.getTimezoneOffset());   // the input wants the local time
    deadline.value = date.toISOString().slice(0, 16);
  }

  async function showHelpers() {
    const type = chosen("Type").value, hint = document.getElementById("hrHint");
    dialog.querySelector(".hr-top .hr-drop b").textContent = type;
    const answer = await fetch("/HospitalRequests/Helpers?type=" + encodeURIComponent(type));
    if (!answer.ok || chosen("Type").value !== type) return;   // the user already chose another type
    const { count, nearest, distance } = await answer.json();
    hint.hidden = false;
    hint.classList.toggle("none", count === 0);
    hint.replaceChildren();
    const add = (text) => { const line = document.createElement("span"); line.textContent = text; hint.append(line, " "); };
    if (count === 0) add(`No hospital has extra ${type} now. You can still send the request.`);
    else {
      add(count === 1 ? `1 hospital has extra ${type}.` : `${count} hospitals have extra ${type}.`);
      add(`Nearest: ${nearest}${distance ? " · " + distance : ""}`);
    }
  }

  document.querySelectorAll("[data-new-request]").forEach((button) => button.addEventListener("click", () => {
    form.querySelector(`[name="NewRequest.Type"][value="${button.dataset.newRequest}"]`).checked = true;
    suggestDeadline();
    showHelpers();
    dialog.showModal();
  }));
  form.addEventListener("change", (e) => {
    if (e.target.name === "NewRequest.Priority") suggestDeadline();
    if (e.target.name === "NewRequest.Type") showHelpers();
  });
  if (dialog.open) showHelpers();   // opened again after an error

  // ---------- 3. The chat ----------
  const chat = document.getElementById("hrChat");
  if (!chat) return;
  const list = chat.querySelector("ul"), send = chat.querySelector("form");
  let shown = null;   // the last answer, so the list is drawn only when something changed

  async function load() {
    const answer = await fetch(chat.dataset.messages);
    if (!answer.ok) return;
    const text = await answer.text();
    if (text === shown) return;
    shown = text;
    list.replaceChildren();
    for (const message of JSON.parse(text)) {
      const line = document.createElement("li"), words = document.createElement("span"), time = document.createElement("small");
      line.className = message.mine ? "mine" : "";
      words.translate = false;               // never translate what people wrote
      words.textContent = message.text;      // textContent = safe, HTML inside a message is shown as text
      time.textContent = message.time;
      line.append(words, time);
      list.append(line);
    }
    if (!list.children.length) list.innerHTML = '<li class="empty">No messages yet</li>';
    list.scrollTop = list.scrollHeight;
  }

  send.addEventListener("submit", async (e) => {
    e.preventDefault();
    const answer = await fetch(send.action, { method: "POST", body: new FormData(send) });   // the form has the security token
    if (!answer.ok) { alert((await answer.json().catch(() => ({}))).message || "Something went wrong. Please try again."); return; }
    send.elements.text.value = "";
    load();
  });

  load();
  setInterval(load, 10000);   // look for new messages every 10 seconds
})();

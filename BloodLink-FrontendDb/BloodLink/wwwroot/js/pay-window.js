/* =====================================================================
   BloodLink — the payment window (Views/Shared/_PayWindow.cshtml)
   It is the same for ads and hall bookings. The card itself is in stripe-pay.js.
   ===================================================================== */
(async function () {
  const dialog = document.getElementById("payWindow");
  if (!dialog) return;   // nothing to pay
  const error = document.getElementById("payError"), button = document.getElementById("payButton");

  // The window has three steps: pay → processing → success
  let step = "pay";
  function show(name) {
    step = name;
    dialog.querySelectorAll("[data-step]").forEach((box) => { box.hidden = box.dataset.step !== name; });
  }
  function showError(text) {
    show("pay");
    error.textContent = text;
    error.hidden = false;
  }

  // While Stripe is working, the × , the Esc key and the area around the window do nothing.
  // After the payment they load the page again, so the new status appears.
  dialog.querySelector("[data-close]").addEventListener("click", (e) => { if (step === "processing") e.preventDefault(); });

  button.disabled = true;
  let card;
  try { card = await StripePay.mount(document.getElementById("payCard"), error); }
  catch (e) { showError(e.message); return; }
  button.disabled = false;

  button.addEventListener("click", async () => {
    if (!document.getElementById("payTerms").checked) return showError(dialog.dataset.termsError);
    error.hidden = true;
    show("processing");
    try {
      const result = await card.pay(dialog.dataset.payUrl);   // the server calculates the amount
      document.getElementById("payMethod").textContent = "Visa •••• " + result.last4;
      show("success");
      celebrate();   // dashboard.js
    } catch (e) { showError(e.message); }
  });
})();

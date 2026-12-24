/* =====================================================================
   BloodLink — "Continue with Google" (Login and Register pages)

   1. Load Google's script and draw the official Google button.
   2. When the user picks a Google account, Google gives us a "credential" (a token).
   3. Put it in the hidden box of the form and send the form to
      AccountController.GoogleLogin or GoogleRegister. The server checks it with Google.

   The page gives the settings in <div id="googleArea" data-client-id data-action data-text>.
   ===================================================================== */
(function () {
  const area = document.getElementById("googleArea");
  if (!area) return;   // Google sign-in is not set up (appsettings.json → Google:ClientId)

  // Google calls this after the user chooses an account.
  function onGoogleCredential(response) {
    const box = document.getElementById("googleCredential");
    box.value = response.credential;
    box.form.action = area.dataset.action;
    box.form.submit();
  }

  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = () => {   // no internet → the button stays hidden
    google.accounts.id.initialize({ client_id: area.dataset.clientId, callback: onGoogleCredential });
    area.hidden = false;
    const holder = document.getElementById("googleButton");
    google.accounts.id.renderButton(holder, {
      theme: "outline",
      size: "large",
      shape: "pill",
      text: area.dataset.text,
      width: Math.min(400, Math.max(240, holder.offsetWidth || 360))
    });
  };
  document.head.appendChild(script);
})();

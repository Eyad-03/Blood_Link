/* =====================================================================
   BloodLink — a small helper to talk to the server without loading the page.
   The pages are normal MVC (links and forms). Only 3 things need this helper:
   the chat, the assistant and the card payment.

     await Api.get("/api/chat/5")
     await Api.post("/api/chat/5", { text: "Hello" })

   The browser sends the sign-in cookie by itself.
   ===================================================================== */
(function () {
  async function request(method, url, body) {
    const options = { method, headers: {} };
    if (body !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    const res = await fetch(url, options);

    // The session is over → sign in, then come back to this page
    if (res.status === 401) {
      location.href = "/Account/Login?returnUrl=" + encodeURIComponent(location.pathname + location.search);
      throw new Error("Please sign in again.");
    }

    // An error page (HTML) or an empty answer is not JSON → data stays null
    const data = await res.json().catch(() => null);
    if (res.ok) return data;
    if (res.status === 403) throw new Error(data?.message || "You don't have access to this.");
    throw new Error(data?.message || "Something went wrong. Please try again.");
  }

  window.Api = {
    get: (url) => request("GET", url),
    post: (url, body) => request("POST", url, body ?? {})
  };
})();

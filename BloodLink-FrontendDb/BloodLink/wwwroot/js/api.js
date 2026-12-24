/* =====================================================================
   BloodLink — tiny helper for calling the backend API.
   Load it BEFORE the page script:  <script src="/js/api.js"></script>

     await Api.get("/api/requests/sent")
     await Api.post("/api/requests", { donorId: 5, priority: "Urgent" })
     await Api.put("/api/requests/5/status", { status: "Accepted" })
     Api.getUser()      // { name, email, role } or null for a guest
     Api.goToLogin()    // open the login page, then come back to this page
     await Api.upload("/api/...", formData)   // send a file (multipart form)
     const blob = await Api.file("/api/...")  // download a protected file

   The browser sends the sign-in cookie with every request by itself.
   window.currentUser is written by Views/Shared/_CurrentUser.cshtml.
   ===================================================================== */
(function () {
  const getUser = () => window.currentUser || null;

  function goToLogin() {
    window.location.href = "/Account/Login?returnUrl=" + encodeURIComponent(location.pathname);
  }

  // Sends a request and returns the JSON answer. Throws an Error with the server message if it fails.
  async function request(method, url, body) {
    const isForm = body instanceof FormData;   // files are sent as a form, everything else as JSON
    const headers = { Accept: "application/json" };
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

    const res = await fetch(url, { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) });

    // The sign-in cookie is missing or expired → sign in again.
    if (res.status === 401) { goToLogin(); throw new Error("Please sign in again."); }

    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch { data = null; } }

    if (!res.ok) {
      const error = new Error((data && data.message) || (res.status === 403 ? "You don't have access to this." : "Something went wrong. Please try again."));
      error.status = res.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  // Downloads a protected file (e.g. a hospital document for the admin) and returns a Blob.
  async function file(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status === 404 ? "The file was not found." : "Could not open the file.");
    return await res.blob();
  }

  // "Sign out" links that JavaScript adds (nav.js) have data-logout: send the hidden form of _CurrentUser.cshtml.
  // (true = "capture" phase, so it still works inside menus that stop click events)
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-logout]");
    if (!el) return;
    e.preventDefault();
    document.getElementById("logoutForm").submit();
  }, true);

  window.Api = {
    get: (url) => request("GET", url),
    post: (url, body) => request("POST", url, body ?? {}),
    put: (url, body) => request("PUT", url, body ?? {}),
    del: (url) => request("DELETE", url),
    upload: (url, formData) => request("POST", url, formData),
    file,
    getUser, goToLogin,
    isLoggedIn: () => getUser() !== null
  };
})();

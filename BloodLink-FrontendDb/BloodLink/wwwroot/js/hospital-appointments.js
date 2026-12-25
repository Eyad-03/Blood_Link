/* =====================================================================
   BloodLink — appointment window
   How many donors are booked at the chosen time?
   The view writes the numbers in data-booked:  { "2026-12-24 10:00": 2 }
   ===================================================================== */
(function () {
  const hint = document.getElementById("apptCap");
  if (!hint) return;   // no window is open, or the time can't change any more
  const date = document.getElementById("apptDate"), time = document.getElementById("apptTime");
  const booked = JSON.parse(hint.dataset.booked), capacity = Number(hint.dataset.capacity);

  function show() {
    const donors = booked[date.value + " " + time.value] || 0;
    const full = donors >= capacity;
    hint.className = "ap-cap" + (full ? " warn" : donors === 0 ? " free" : "");
    if (donors === 0) hint.textContent = "No other donors are booked at this time.";
    else if (full) hint.textContent = `This slot is full (${donors} donors already confirmed). Consider another time.`;
    else if (donors === 1) hint.textContent = "1 other donor is already confirmed at this time.";
    else hint.textContent = `${donors} other donors are already confirmed at this time.`;
  }
  date.addEventListener("change", show);
  time.addEventListener("change", show);
  show();
})();

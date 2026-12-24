/* =====================================================================
   BloodLink — "List your venue" page (Views/Hall/List.cshtml)
   The form is a normal MVC form: HallController.List checks it and saves it.
   This file only helps while filling it:
     1. shows the chosen photo and the file names
     2. writes the IBAN in groups of 4
     3. checks things the browser cannot check alone (a wrong form would lose the chosen files)
     4. marks the step you are filling now
   ===================================================================== */
const form = document.getElementById("venueForm");
const steps = document.querySelectorAll(".va-steps li");

// ---------- 1. The photo and the files ----------
form.querySelector(".va-photo input").addEventListener("change", (e) => {
  const file = e.target.files[0], preview = document.getElementById("photoPreview");
  preview.classList.toggle("hidden", !file);
  e.target.parentElement.classList.toggle("has-file", !!file);
  if (file) preview.querySelector("img").src = URL.createObjectURL(file);
});

form.querySelectorAll(".va-doc input").forEach((input) => input.addEventListener("change", () => {
  input.parentElement.querySelector(".file-name").textContent = input.files[0]?.name || "Choose a file";
  input.parentElement.classList.toggle("has-file", !!input.files[0]);   // green row
}));

// ---------- 2. The IBAN: "JO94CBJO0010" → "JO94 CBJO 0010" ----------
form.elements.Iban.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\s/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
});

// ---------- 3. Checks before sending ----------
// setCustomValidity("text") → the browser shows this message and does not send the form.  "" = no problem.
form.addEventListener("change", () => {
  const events = form.querySelectorAll('[name="Events"]');
  const chosen = [...events].some((box) => box.checked);
  events[0].setCustomValidity(chosen ? "" : tr("Choose at least one event type the venue supports."));

  form.querySelectorAll('[type="file"]').forEach((input) => {
    const tooBig = input.files[0]?.size > 10 * 1024 * 1024;
    input.setCustomValidity(tooBig ? tr("The file is larger than 10 MB.") : "");
  });
});
form.dispatchEvent(new Event("change"));   // check once at the start

// Do not send the form twice
form.addEventListener("submit", () => { form.querySelector('[type="submit"]').disabled = true; });

// ---------- 4. The steps on the side ----------
// When a part of the form is in the middle of the screen, its step becomes "active".
const watcher = new IntersectionObserver((parts) => parts.forEach((part) => {
  if (!part.isIntersecting) return;
  steps.forEach((li) => li.classList.toggle("active", li.dataset.step === part.target.id));
}), { rootMargin: "-45% 0px -45% 0px" });
document.querySelectorAll(".va-section").forEach((section) => watcher.observe(section));
steps[0].classList.add("active");

// Press a step → go to its part
steps.forEach((li) => li.addEventListener("click", () => document.getElementById(li.dataset.step).scrollIntoView({ behavior: "smooth" })));

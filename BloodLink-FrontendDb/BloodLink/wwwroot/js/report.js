/* =====================================================================
   BloodLink — "Report an issue" page (Views/Home/Report.cshtml)
   The form is a normal MVC form: HomeController.Report checks it and saves it.
   This file only helps while filling it:
     1. writes on the ticket (the preview on the left)
     2. the barcode of the ticket
     3. the chosen files: drag and drop, remove one, too many or too big
     4. the button "Copy reference" after sending
   ===================================================================== */
const byId = (id) => document.getElementById(id);
const form = byId("reportForm");   // null after sending: the page shows "Report sent"

// ---------- 1. The ticket ----------
function updateTicket() {
  const field = (name) => form.elements[name].value.trim();
  byId("tkFrom").textContent = [field("Name"), field("Role")].filter(Boolean).join(", ");
  byId("tkCat").textContent = field("Category");
  byId("tkAbout").textContent = field("Related");
  byId("tkTitle").textContent = field("Title");
  byId("tkText").textContent = field("Body");
  byId("tkPrio").textContent = field("Priority") + " priority";
  byId("ticket").dataset.prio = field("Priority").toLowerCase();
  byId("descCount").textContent = field("Body").length;
}

// ---------- 2. The barcode ----------
// Only a decoration. The lines come from the letters of the reference, so every ticket looks different.
function drawBarcode(reference) {
  let x = 0, lines = "";
  const add = (width, black) => {
    if (black) lines += `<rect x="${x}" y="0" width="${width}" height="40"/>`;
    x += width;
  };
  [1, 1, 1, 2].forEach((width, i) => add(width, i % 2 === 0));
  for (const letter of reference) {
    const code = letter.charCodeAt(0);
    for (let i = 0; i < 5; i++) add(1 + ((code >> i) & 1) + (i === 4 ? 1 : 0), i % 2 === 0);
    add(2, false);
  }
  [2, 1, 1, 1].forEach((width, i) => add(width, i % 2 === 0));
  byId("tkCode").setAttribute("viewBox", `0 0 ${x} 40`);
  byId("tkCode").innerHTML = lines;
}
drawBarcode(byId("tkId").textContent);

if (form) {
  form.addEventListener("input", updateTicket);
  updateTicket();

  // The server found a mistake → go to the first wrong field
  document.querySelector(".field-validation-error")?.parentElement.scrollIntoView({ block: "center" });

  // Do not send the form twice
  form.addEventListener("submit", () => { form.querySelector('[type="submit"]').disabled = true; });

  // ---------- 3. The files ----------
  const MAX_FILES = 5, MAX_SIZE = 10 * 1024 * 1024;   // the same limits as HomeController
  const input = byId("Files"), drop = byId("dropzone"), message = byId("fileMsg");
  const allowed = input.accept.split(",");            // ".pdf", ".png", ...
  let files = [];

  // Puts our list inside the file input (so the form sends it) and shows the names.
  function showFiles() {
    const box = new DataTransfer();
    files.forEach((file) => box.items.add(file));
    input.files = box.files;

    byId("fileList").replaceChildren(...files.map((file) => {
      const item = document.createElement("li"), name = document.createElement("span"), remove = document.createElement("button");
      item.className = "chip";
      name.textContent = name.title = file.name;
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${file.name}`);
      remove.addEventListener("click", () => { files = files.filter((f) => f !== file); message.textContent = ""; showFiles(); });
      item.append(name, remove);
      return item;
    }));
  }

  function addFiles(newFiles) {
    message.textContent = "";
    for (const file of newFiles) {
      const type = "." + file.name.split(".").pop().toLowerCase();
      if (files.some((f) => f.name === file.name && f.size === file.size)) continue;   // already in the list
      if (files.length === MAX_FILES) message.textContent = `You can attach up to ${MAX_FILES} files.`;
      else if (!allowed.includes(type)) message.textContent = `${file.name}: only images, PDF, Word or MP4 files are allowed.`;
      else if (file.size === 0) message.textContent = `The file ${file.name} is empty.`;
      else if (file.size > MAX_SIZE) message.textContent = `The file ${file.name} is larger than 10 MB.`;
      else files.push(file);
    }
    showFiles();
  }

  input.addEventListener("change", () => addFiles([...input.files]));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); addFiles([...e.dataTransfer.files]); });
}

// ---------- 4. "Copy reference" ----------
byId("copyId")?.addEventListener("click", async () => {
  const label = byId("copyId").firstElementChild;
  try {
    await navigator.clipboard.writeText(byId("doneId").textContent);
    label.textContent = "Copied";
  } catch {   // the browser did not allow it → select the text, so the user can copy it
    getSelection().selectAllChildren(byId("doneId"));
    label.textContent = "Press Ctrl+C to copy";
  }
  setTimeout(() => { label.textContent = "Copy reference"; }, 2000);
});

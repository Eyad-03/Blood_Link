/* ==========================================================
   Arabic / English

   The pages are written in English. When the visitor chooses Arabic, this file:
     1. turns the page to right-to-left,
     2. mirrors the CSS (left ↔ right), so every page needs only one CSS file,
     3. replaces every English text with its Arabic text from ar.js
        (also the texts that the other JavaScript files add later).
   When the language is English, nothing here changes the page.

   The choice is saved in the cookie "bloodlinkLang".
   Views/Shared/_Language.cshtml reads the cookie and loads ar.js only for Arabic.

   Useful in the HTML:
     translate="no"      → do not translate this element (names, messages people wrote)
     data-ar="..."       → use this Arabic text here, instead of the dictionary
     data-lang-switch    → a button that changes the language
   Useful in the CSS:
     --no-flip: 1;       → do not mirror this rule
   ========================================================== */
(function () {
  "use strict";

  const arabic = /(?:^|; )bloodlinkLang=ar/.test(document.cookie) && !!window.AR;

  /* ---------- The language button ---------- */
  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest("[data-lang-switch]")) return;
    document.cookie = "bloodlinkLang=" + (arabic ? "en" : "ar") + "; path=/; max-age=31536000; samesite=lax";
    location.reload();
  });

  // English: the texts stay as they are.
  window.tr = (text) => text;
  window.toEnglish = (text) => text;
  if (!arabic) return;

  document.documentElement.lang = "ar";
  document.documentElement.dir = "rtl";


  /* ==========================================================
     1. THE DICTIONARY
     ========================================================== */
  const LRM = "\u200E";                                        // invisible mark: keeps "O-" and "+962 7..." in the right order
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  const exact = new Map();                                     // "Save changes" → "حفظ التغييرات"
  const anyCase = new Map();                                   // the same in small letters, for "SAVE CHANGES"
  const patterns = [];                                         // "{0} requests" → a regular expression
  const english = new Map();                                   // Arabic → English (used by toEnglish)

  Object.entries(window.AR).forEach(([en, ar]) => {
    if (!/\{\d/.test(en)) {
      exact.set(en, ar);
      if (!anyCase.has(en.toLowerCase())) anyCase.set(en.toLowerCase(), ar);
      if (!english.has(ar)) english.set(ar, en);
      return;
    }
    const order = [];
    const literal = en.replace(/\{\d#?\}/g, "");
    // With only a few fixed letters ("to {0}") the changing part must be short, so a long sentence is not matched by mistake.
    const part = literal.replace(/[^a-z]/gi, "").length < 6 ? "([^.!?\\n]{0,40}?)" : "([^\\n]*?)";
    const source = en.split(/(\{\d#?\})/).map((piece) => {
      const hole = /^\{(\d)(#?)\}$/.exec(piece);
      if (!hole) return piece.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
      order.push(Number(hole[1]));
      const isNumber = hole[2] || ar.includes(`{${hole[1]} `);
      return isNumber ? "([\\d.,]+)" : part;
    }).join("");
    patterns.push({ rule: new RegExp("^" + source + "$", "i"), order, ar, size: literal.length, pieces: en.split(" · ").length });
  });
  patterns.sort((a, b) => b.size - a.size);                    // the most exact pattern first

  /* A number with its noun:  1 → يوم واحد   2 → يومان   3–10 → 3 أيام   11+ → 11 يومًا   100 → 100 يوم */
  const NOUNS = {
    "دقيقة": ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"], "ساعة": ["ساعة واحدة", "ساعتين", "ساعات", "ساعة"],
    "يوم": ["يوم واحد", "يومين", "أيام", "يومًا"], "سنة": ["سنة واحدة", "سنتان", "سنوات", "سنة"],
    "عنصر": ["عنصر واحد", "عنصران", "عناصر", "عنصرًا"], "مستخدم": ["مستخدم واحد", "مستخدمان", "مستخدمين", "مستخدمًا"],
    "طلب": ["طلب واحد", "طلبان", "طلبات", "طلبًا"], "حجز": ["حجز واحد", "حجزان", "حجوزات", "حجزًا"],
    "شخص": ["شخص واحد", "شخصان", "أشخاص", "شخصًا"], "ضيف": ["ضيف واحد", "ضيفان", "ضيوف", "ضيفًا"],
    "فعالية": ["فعالية واحدة", "فعاليتان", "فعاليات", "فعالية"], "قاعة": ["قاعة واحدة", "قاعتان", "قاعات", "قاعة"],
    "وحدة": ["وحدة واحدة", "وحدتان", "وحدات", "وحدة"], "فصيلة": ["فصيلة واحدة", "فصيلتان", "فصائل", "فصيلة"],
    "تنبيه": ["تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهًا"], "رسالة": ["رسالة واحدة", "رسالتان", "رسائل", "رسالة"],
    "تبرع": ["تبرع واحد", "تبرعان", "تبرعات", "تبرعًا"], "متبرع": ["متبرع واحد", "متبرعان", "متبرعين", "متبرعًا"],
    "سجل": ["سجل واحد", "سجلان", "سجلات", "سجلًا"], "ملف": ["ملف واحد", "ملفان", "ملفات", "ملفًا"],
    "مستشفى": ["مستشفى واحد", "مستشفيان", "مستشفيات", "مستشفى"], "حرف": ["حرف واحد", "حرفان", "أحرف", "حرفًا"]
  };
  function count(value, noun) {
    const n = Number(String(value).replace(/,/g, "")), forms = NOUNS[noun];
    if (!forms || !Number.isInteger(n)) return value + " " + noun;
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    const last = n % 100;
    return value + " " + (last >= 3 && last <= 10 ? forms[2] : last >= 11 ? forms[3] : noun);
  }

  /* Dates and times: "Mon 14 Dec 2026", "9:30 AM" → only the words change. */
  const DATE_WORDS = {
    am: "ص", pm: "م", at: "في", on: "في", today: "اليوم", tomorrow: "غدًا", yesterday: "أمس", km: "كم", kg: "كغ", ml: "مل", jod: "دينار", min: "دقيقة", mb: "ميغابايت", kb: "كيلوبايت",
    mon: "الإثنين", tue: "الثلاثاء", wed: "الأربعاء", thu: "الخميس", fri: "الجمعة", sat: "السبت", sun: "الأحد",
    monday: "الإثنين", tuesday: "الثلاثاء", wednesday: "الأربعاء", thursday: "الخميس", friday: "الجمعة", saturday: "السبت", sunday: "الأحد",
    jan: "كانون الثاني", feb: "شباط", mar: "آذار", apr: "نيسان", may: "أيار", jun: "حزيران", jul: "تموز", aug: "آب", sep: "أيلول", sept: "أيلول", oct: "تشرين الأول", nov: "تشرين الثاني", dec: "كانون الأول",
    january: "كانون الثاني", february: "شباط", march: "آذار", april: "نيسان", june: "حزيران", july: "تموز", august: "آب", september: "أيلول", october: "تشرين الأول", november: "تشرين الثاني", december: "كانون الأول"
  };
  function dateText(s) {
    const words = s.match(/[A-Za-z]+/g);
    if (!words || (!/\d/.test(s) && words.length > 2) || !words.every((w) => DATE_WORDS[w.toLowerCase()])) return null;
    return s.replace(/[A-Za-z]+/g, (w) => DATE_WORDS[w.toLowerCase()]).replace(/,/g, "،");
  }

  const mirrorArrows = (s) => s.replace(/[→←↗]/g, (c) => ({ "→": "←", "←": "→", "↗": "↖" })[c]);
  const isBlood = (s) => /^(A|B|AB|O)[+\-−]$/.test(s);

  /* English text → Arabic text, or null when the text is not in the dictionary. */
  const remembered = new Map();
  const written = new Set();                                   // our own Arabic results: they must not be translated again
  function find(s) {
    if (written.has(s)) return null;
    if (!remembered.has(s)) {
      if (remembered.size > 5000) { remembered.clear(); written.clear(); }
      const result = search(s);
      remembered.set(s, result);
      if (result) written.add(clean(result));
    }
    return remembered.get(s);
  }
  const part = (s) => { s = clean(s); return isBlood(s) || /^\+\d/.test(s) ? LRM + s + LRM : find(s) || s; };

  function search(s) {
    if (!/[A-Za-z]/.test(s)) return null;
    if (s === "Blood" || s === "Link") return null;            // the name of the site is written in two pieces
    if (/^[A-Z]{2}$/.test(s)) return null;                     // the first letters of a name: "AM", "OR"
    s = s.replace(/\b([A-Z][a-z]{2,8}) (\d{1,2}), (\d{4})/g, "$2 $1 $3");         // "Dec 20, 2026" → "20 Dec 2026"
    const ready = exact.get(s) || anyCase.get(s.toLowerCase());
    if (ready !== undefined) return ready;

    // A sign before or after the text: "✓ Confirmed", "See all →"
    const sign = /^([^A-Za-z0-9"“{(+\u0600-\u06FF]*)(.*?)([^A-Za-z0-9"”})+%.!?\u0600-\u06FF]*)$/.exec(s);
    if (sign && (sign[1] || sign[3]) && sign[2] && !/\b(A|B|AB|O)-$/.test(s)) {   // the "-" of "O-" is not a sign
      const inside = find(sign[2]);
      if (inside) return mirrorArrows(sign[1]) + inside + mirrorArrows(sign[3]).replace(/,/g, "،");
    }

    const date = dateText(s);
    if (date) return date;

    const pieces = s.split(" · ").length;
    for (const p of patterns) {
      const m = p.pieces === pieces && p.rule.exec(s);
      if (!m) continue;
      const values = {};
      p.order.forEach((n, i) => { values[n] = m[i + 1]; });
      return p.ar.replace(/\{(\d)(?: ([^}]+))?\}/g, (_, n, noun) => {
        const v = values[n] === undefined ? "" : values[n];
        if (noun) return count(v, noun);
        return v.trim() ? (/^\s/.test(v) ? " " : "") + part(v) + (/\s$/.test(v) ? " " : "") : v;
      });
    }

    // "Irbid · Donor · 5 days": translate every piece
    if (s.includes(" · ")) {
      const list = s.split(" · "), done = list.map((p) => find(p));
      if (done.some(Boolean)) return done.map((d, i) => d || part(list[i])).join(" · ");
    }

    // "Irbid, Jordan"
    if (s.length < 90 && !/[.!?](\s|$)/.test(s) && s.includes(", ")) {
      const list = s.split(", "), done = list.map((p) => find(p));
      if (done[done.length - 1]) return done.map((d, i) => d || part(list[i])).join("، ");
    }
    // "Al Hayat Hospital → Amman Business Hall"
    if (s.includes(" → ")) return s.split(" → ").map(part).join(" ← ");
    // "A+, B+ and O+"
    if (/^((A|B|AB|O)[+-](, | and )?)+$/.test(s)) return s.split(/, | and /).map(part).join(" و");
    return null;
  }

  window.tr = (text) => { const s = clean(String(text)); return find(s) || text; };
  window.toEnglish = (text) => english.get(clean(String(text))) || text;


  /* ==========================================================
     2. THE TEXTS OF THE PAGE
     ========================================================== */
  const SKIP = 'script,style,noscript,textarea,code,[translate="no"],.chat-msg p,.bl-bot-msg';   // messages stay as people wrote them
  const ATTRIBUTES = ["placeholder", "title", "aria-label", "alt", "data-empty"];

  function translateText(node) {
    const parent = node.parentElement, value = node.nodeValue;
    if (!parent || !/\S/.test(value)) return;
    const s = clean(value);
    let result = null;
    if (isBlood(s) || /^\+\d[\d\s-]+$/.test(s)) result = LRM + s + LRM;
    else if (parent.closest(SKIP)) return;
    // A sentence that stays in English: keep its full stop at its end.
    else if (/^[A-Za-z][^\u0600-\u06FF\u200E]*[.!?)]$/.test(s) && !find(s)) result = s + LRM;
    else if (parent.dataset.ar !== undefined) result = parent.dataset.ar;
    else if (/^[→←↗]$/.test(s)) result = parent.dataset.arrow ? null : (parent.dataset.arrow = "1", mirrorArrows(s));   // once only
    else result = find(s);
    if (result === null || result === s) return;
    // The value of an <option> without value="" is its text: keep the English value, the server and the filters use it.
    if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) parent.setAttribute("value", s);
    node.nodeValue = (/^\s/.test(value) ? " " : "") + result + (/\s$/.test(value) ? " " : "");
  }

  function translateAttributes(el) {
    if (el.closest('[translate="no"]')) return;
    ATTRIBUTES.forEach((name) => {
      const value = el.getAttribute(name);
      const result = value && find(clean(value));
      if (result && result !== value) el.setAttribute(name, result);
    });
  }

  function translateTree(root) {
    if (root.nodeType === 3) return translateText(root);
    if (root.nodeType !== 1 || root.matches("script,style")) return;
    translateAttributes(root);
    root.querySelectorAll(ATTRIBUTES.map((a) => `[${a}]`).join(",")).forEach(translateAttributes);
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const list = [];
    while (texts.nextNode()) list.push(texts.currentNode);
    list.forEach(translateText);
  }

  // While the browser is still reading the page, the last text may be only half there: wait for the rest.
  let waiting = [];
  const unfinished = (node) => {
    if (document.readyState !== "loading") return false;
    for (let n = node; n && n !== document.documentElement; n = n.parentNode) if (n.nextSibling) return false;
    return true;
  };
  function work(node) {
    if (node.nodeType === 3 && unfinished(node)) waiting.push(node); else translateTree(node);
  }

  new MutationObserver((changes) => {
    if (waiting.length) { const list = waiting; waiting = []; list.forEach(work); }
    changes.forEach((c) => {
      if (c.type === "childList") c.addedNodes.forEach((n) => {
        if (!n.isConnected) return;
        if (n.nodeName === "LINK") n.addEventListener("load", mirrorCss);
        work(n);
      });
      else if (c.type === "characterData") work(c.target);
      else translateAttributes(c.target);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });

  document.addEventListener("DOMContentLoaded", () => { mirrorCss(); waiting = []; translateTree(document.documentElement); });

  // Texts outside the page: the browser's own boxes, and the charts (they are drawn, not written)
  ["alert", "confirm"].forEach((name) => { const real = window[name].bind(window); window[name] = (text) => real(window.tr(text)); });
  const draw = CanvasRenderingContext2D.prototype;
  ["fillText", "strokeText", "measureText"].forEach((name) => {
    const real = draw[name];
    draw[name] = function (text, ...rest) {
      if (!this.canvas.isConnected) return real.call(this, text, ...rest);         // the certificate has both languages already
      const words = typeof text === "string" ? window.tr(text) : text;
      if (words !== text && !this.font.includes("Cairo")) this.font = this.font.replace(/(px(?:\/\S+)? )/, '$1"Cairo Arabic", ');
      return real.call(this, words, ...rest);
    };
  });


  /* ==========================================================
     3. THE CSS: LEFT ↔ RIGHT
     ========================================================== */
  const swap = (s) => s.replace(/left|right/g, (w) => (w === "left" ? "right" : "left"));
  const minus = (v) => (/^-?0(px|%|deg)?$/.test(v) ? v : /^-[\d.]/.test(v) ? v.slice(1) : /^[\d.]/.test(v) ? "-" + v : `calc(-1 * ${v})`);
  const VALUES = "((?:[^(),]|\\([^()]*(?:\\([^()]*\\)[^()]*)*\\))+)";         // one value, brackets allowed: calc(100% - 4px)
  const moveX = new RegExp(`(translateX|translate3d|translate|rotateY|rotateZ|rotate|skewX)\\(${VALUES}`, "g");
  const mirrorTransform = (v) => v.replace(moveX, (_, fn, x) => `${fn}(${minus(x.trim())}`);
  // The first number of a shadow is left/right (the second is up/down and must stay). A colour may come before it.
  const mirrorShadow = (v) => v.split(/,(?![^(]*\))/)
    .map((layer) => layer.replace(/^(\s*(?:(?:[\w-]+\(.*?\)+|#\w+|[a-z]+)\s+)*)(-?[\d.]+(?:px)?)(?=\s)/, (_, before, x) => before + (parseFloat(x) ? minus(x) : x))).join(",");
  const mirrorImage = (v) => swap(v)
    .replace(/(linear-gradient\()(-?[\d.]+)deg/g, (_, a, deg) => `${a}${-deg}deg`)
    .replace(/ at (-?[\d.]+)%/g, (_, x) => ` at ${100 - x}%`)
    .replace(/ at 0(?= )/g, " at 100%")
    .replace(/ at (-?[\d.]+)px/g, (_, x) => ` at calc(100% - ${x}px)`);
  const mirrorPosition = (v) => /left|right/.test(v) ? swap(v)
    : v.split(",").map((p) => p.trim().replace(/^(-?[\d.]+)%/, (_, x) => 100 - x + "%").replace(/^([\d.]+px)$/, "right $1")).join(", ");
  // In "0 1px 2px 3px" the second and the last value change places.
  const mirrorSides = (v) => { const p = v.match(/(?:[^\s(]|\((?:[^()]|\([^()]*\))*\))+/g) || []; return p.length === 4 ? [p[0], p[3], p[2], p[1]].join(" ") : v; };

  function mirrorRule(style) {
    if (style.getPropertyValue("--no-flip")) return;
    const names = Array.from(style), changes = [];
    const get = (n) => style.getPropertyValue(n);
    const change = (n, value, from) => changes.push([n, value, style.getPropertyPriority(from || n)]);
    const sides = new Set();

    names.forEach((n) => {
      const v = get(n);
      if (!v || /var\(--(mx|tx|x|ix)\b/.test(v)) return;                         // positions that JavaScript measures from the left
      if (n.startsWith("--")) return;
      if (/left|right/.test(n)) { sides.add(n); return; }
      if (/^(text-align|float|clear)$/.test(n)) { if (/left|right/.test(v)) change(n, swap(v)); }
      else if (n === "transform" || n === "translate" || n === "rotate") {
        const r = n === "transform" ? mirrorTransform(v) : v.replace(/^\S+/, minus);
        if (r !== v && v !== "none") change(n, r);
      }
      else if (n === "transform-origin") { const r = v.replace(/^(-?[\d.]+)%/, (_, x) => 100 - x + "%"); change(n, swap(r)); }
      else if (n === "box-shadow") change(n, mirrorShadow(v));
      else if (/image$/.test(n) && /gradient/.test(v)) change(n, mirrorImage(v));
      else if (/position-x$/.test(n)) change(n, mirrorPosition(v));
      else if (n === "letter-spacing") change(n, "normal");                      // Arabic letters are joined
      else if (n === "font-family" && v !== "inherit") change(n, `"Cairo Arabic", ${v}`);   // the Arabic letters (language.css)
    });
    if (get("text-overflow") === "ellipsis") {                                   // English text inside Arabic is cut at its end, not at its start
      change("unicode-bidi", "plaintext");
      if (!get("text-align")) change("text-align", "right");
    }
    // Shorthands with a var(): the browser keeps them as one text.
    ["padding", "margin", "inset", "border-width", "border-color", "border-style"].forEach((n) => { const v = get(n); if (/var\(/.test(v)) change(n, mirrorSides(v)); });
    ["border-left", "border-right"].forEach((n) => { const v = get(n); if (/var\(/.test(v)) { change(n, "", n); change(swap(n), v, n); } });
    ["background"].forEach((n) => { const v = get(n); if (/var\(/.test(v) && /left|right|\ddeg| at /.test(v)) change(n, mirrorImage(v)); });
    const font = get("font");
    if (/var\(/.test(font)) change("font", font.replace(/(\s)((?:var\(--[\w-]+\)|"[^"]+"|'[^']+'|[A-Z][\w ]+)(?:,.*)?)$/, '$1"Cairo Arabic", $2'));
    if (/var\(/.test(get("border-radius"))) { const p = get("border-radius").split(" "); if (p.length === 4) change("border-radius", [p[1], p[0], p[3], p[2]].join(" ")); }

    const moved = [...sides].map((n) => [n, get(n), style.getPropertyPriority(n)]);
    changes.filter((c) => c[1] === "").forEach(([n]) => style.removeProperty(n));
    moved.forEach(([n]) => style.removeProperty(n));
    moved.forEach(([n, v, p]) => style.setProperty(swap(n), v, p));
    changes.filter((c) => c[1] !== "").forEach(([n, v, p]) => style.setProperty(n, v, p));
  }

  const mirrored = new WeakSet();
  function mirrorCss() {
    const walk = (rules) => Array.from(rules).forEach((r) => { if (r.style && r.type !== 5) mirrorRule(r.style); if (r.cssRules && r.cssRules.length) walk(r.cssRules); });
    Array.from(document.styleSheets).forEach((sheet) => {
      if (mirrored.has(sheet) || /\/language\.css/.test(sheet.href || "")) return;
      let rules;
      try { rules = sheet.cssRules; } catch { return; }                          // a file of another website (fonts, the map)
      mirrored.add(sheet);
      walk(rules);
    });
  }
  window.mirrorCss = mirrorCss;
  mirrorCss();
})();

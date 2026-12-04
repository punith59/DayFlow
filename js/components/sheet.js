import { hardenTextFields } from "../textfield.js";
import { sheetOpened, clearDraft } from "../session.js";
import { haptic } from "../haptics.js";

const backdrop = document.getElementById("sheet-backdrop");
export const sheet = document.getElementById("sheet");

const MOBILE = "(max-width: 559px)";
const isOpen = () => !sheet.classList.contains("hidden");
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- Android back button / back swipe closes the open window instead of leaving the screen ----
let pushed = false;   // we added one history entry for the open window
let swallow = false;  // the next popstate is our own cleanup

function pushEntry() {
  if (pushed) return;
  if (document.querySelector(".np")) return; // the note page manages its own back step
  try { history.pushState({ dfSheet: 1 }, "", location.href); pushed = true; } catch (e) { /* no history API */ }
}
function dropEntry() {
  if (!pushed) return;
  // Wait a tick: if another window opens straight away (closeSheet(); openSheet(...)) the entry is reused.
  setTimeout(() => {
    if (!pushed || isOpen()) return;
    pushed = false;
    if (document.querySelector(".np")) return; // a note page opened meanwhile: leave its history alone
    swallow = true;
    try { history.back(); } catch (e) { swallow = false; }
  }, 0);
}
window.addEventListener("popstate", () => {
  if (swallow) { swallow = false; return; }
  if (pushed) { pushed = false; if (isOpen()) doClose(0); }
});

backdrop.addEventListener("click", () => closeSheet());

export function openSheet(html) {
  // A window replaced in the same breath (menu -> form) shouldn't show the old one sliding away.
  document.querySelectorAll(".sheet-ghost, .sheet-backdrop-ghost").forEach((g) => {
    if (performance.now() - Number(g.dataset.t || 0) < 60) g.remove();
  });
  sheet.innerHTML = html;
  sheet.insertAdjacentHTML("afterbegin", `<div class="sheet-grab" aria-hidden="true"></div>`);
  hardenTextFields(sheet);
  sheetOpened();
  pushEntry();
  sheet.style.transform = "";
  sheet.style.transition = "";
  backdrop.style.opacity = "";
  sheet.classList.remove("hidden");
  backdrop.classList.remove("hidden");
  sheet.scrollTop = 0;
  // Ghost-click guard: the tap that opened this sheet can still fire a native
  // click at the same screen spot. Ignore pointer input for two frames.
  sheet.style.pointerEvents = "none";
  backdrop.style.pointerEvents = "none";
  requestAnimationFrame(() => requestAnimationFrame(() => {
    sheet.style.pointerEvents = "";
    backdrop.style.pointerEvents = "";
  }));
}

// A copy of the window slides away while the real one is already gone, so nothing waits on the animation.
function ghostOut(dragY) {
  if (reduceMotion() || !isOpen()) return;
  const mobile = window.matchMedia(MOBILE).matches;
  const t = String(performance.now());
  const g = sheet.cloneNode(true);
  g.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  g.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
  g.removeAttribute("id");
  g.classList.add("sheet-ghost");
  g.setAttribute("aria-hidden", "true");
  g.inert = true;
  g.dataset.t = t;
  g.style.pointerEvents = "none";
  g.style.transition = "none";
  g.style.transform = mobile ? `translateY(${dragY || 0}px)` : "";
  const b = backdrop.cloneNode(false);
  b.removeAttribute("id");
  b.classList.add("sheet-backdrop-ghost");
  b.dataset.t = t;
  b.style.pointerEvents = "none";
  b.style.transition = "none";
  sheet.after(g);
  backdrop.after(b);
  g.scrollTop = sheet.scrollTop;
  void g.offsetWidth;
  if (mobile) {
    g.style.transition = "transform .22s cubic-bezier(.4,0,1,1)";
    g.style.transform = "translateY(100%)";
  } else {
    g.style.transition = "opacity .15s ease";
    g.style.opacity = "0";
  }
  b.style.transition = "opacity .22s ease";
  b.style.opacity = "0";
  setTimeout(() => { g.remove(); b.remove(); }, 280);
}

function doClose(dragY) {
  clearDraft();
  ghostOut(dragY);
  sheet.classList.add("hidden");
  backdrop.classList.add("hidden");
  sheet.innerHTML = "";
  sheet.style.transform = "";
  sheet.style.transition = "";
  backdrop.style.opacity = "";
  dropEntry();
}

export function closeSheet() { doClose(0); }

export function wireSheetClose() {
  const btn = sheet.querySelector('[data-action="close"]');
  if (btn) btn.addEventListener("click", closeSheet);
}

export function notifyChanged() {
  document.dispatchEvent(new CustomEvent("dayflow:refresh"));
}

// ---- Drag the window down by its top edge or title to close it (phone layout) ----
{
  let drag = null;
  const zone = (t) => t.closest && t.closest(".sheet-grab, .sheet-title");
  sheet.addEventListener("pointerdown", (e) => {
    if (!window.matchMedia(MOBILE).matches || (e.button !== undefined && e.button !== 0)) return;
    if (!zone(e.target) || e.target.closest("button, input, textarea, select, a, .tx")) return;
    drag = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp, dy: 0, last: e.clientY, lastT: e.timeStamp, v: 0, passed: false };
    try { sheet.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    sheet.style.transition = "none";
  });
  sheet.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const raw = e.clientY - drag.y0;
    drag.dy = raw > 0 ? raw : raw / 6; // a little resistance if pulled up
    const dt = e.timeStamp - drag.lastT;
    if (dt >= 8) { drag.v = (e.clientY - drag.last) / dt; drag.last = e.clientY; drag.lastT = e.timeStamp; } // flick speed, ignoring sub-frame noise
    sheet.style.transform = `translateY(${drag.dy}px)`;
    backdrop.style.opacity = String(Math.max(0.15, 1 - Math.max(0, drag.dy) / (sheet.offsetHeight || 400)));
    const past = drag.dy > 90;
    if (past && !drag.passed) haptic(6);
    drag.passed = past;
  });
  const end = (cancel) => (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!cancel && (d.dy > 90 || (d.v > 0.6 && d.dy > 20))) { haptic(8); doClose(d.dy); return; }
    sheet.style.transition = "transform .2s cubic-bezier(.2,.8,.3,1)";
    sheet.style.transform = "translateY(0)";
    backdrop.style.opacity = "";
    setTimeout(() => { if (isOpen()) { sheet.style.transition = ""; sheet.style.transform = ""; } }, 220);
  };
  sheet.addEventListener("pointerup", end(false));
  sheet.addEventListener("pointercancel", end(true));
}

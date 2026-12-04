import { store } from "./store.js";
import { onRouteChange, initRouter, currentRoute, navigate } from "./router.js";
import { openAddMenu } from "./modal.js";
import { openCreateMenu, openTaskComposer, openEventComposer, openDeadlineComposer } from "./forms.js";
import { openGoalComposer } from "./components/goalSheet.js";
import { openNotePage, notePageState } from "./components/notePage.js";
import { registerViewState, registerNoteState, restoreUiEarly, startSession, takeDraft, applyDraft, takeScroll, LAUNCH } from "./session.js";
import { renderToday, getTodaySelectedDate, setTodaySelectedDate, getTodayCreatePresetDate } from "./screens/today.js";
import { getCalendarCreatePresetDate, getCalendarState, setCalendarState } from "./screens/calendar.js";
import { renderCalendar } from "./screens/calendar.js";
import { renderDiary, diaryFabAction, getDiaryState, setDiaryState } from "./screens/diary.js";
import { renderGoals, goalsFabAction, getGoalsState, setGoalsState } from "./screens/goals.js";
import { renderMore, resetMore } from "./screens/more.js";
import { startTextFieldGuard } from "./textfield.js";
import { haptic } from "./haptics.js";

const SCREENS = [
  { id: "today", label: "Today", icon: "○", render: renderToday },
  { id: "calendar", label: "Calendar", icon: "▦", render: renderCalendar },
  { id: "diary", label: "Diary", icon: "▤", render: renderDiary },
  { id: "goals", label: "Goals", icon: "◎", render: renderGoals },
  { id: "more", label: "More", icon: "⋯", render: renderMore },
];

// On a touchscreen a tap leaves the :hover look stuck on whatever you last touched, which no phone app does. Drop those rules there.
function dropStickyHover() {
  if (!window.matchMedia("(hover: none)").matches) return;
  const strip = (rules) => {
    for (let i = rules.length - 1; i >= 0; i--) {
      const r = rules[i];
      if (r.cssRules && !r.selectorText) { strip(r.cssRules); continue; }
      if (!r.selectorText || r.selectorText.indexOf(":hover") < 0) continue;
      const keep = r.selectorText.split(",").map((x) => x.trim()).filter((x) => x.indexOf(":hover") < 0);
      try {
        if (keep.length) r.selectorText = keep.join(", ");
        else (r.parentRule || r.parentStyleSheet).deleteRule(i);
      } catch (e) { /* leave it */ }
    }
  };
  for (const sh of Array.from(document.styleSheets)) { try { strip(sh.cssRules); } catch (e) { /* cross-origin sheet */ } }
}
dropStickyHover();

const view = document.getElementById("view");
const navBar = document.getElementById("nav-bar");
const fab = document.getElementById("fab");

function navItemHtml(screen, active) {
  return `<button class="nav-item ${active ? "active" : ""}" data-nav="${screen.id}">
    <span class="nav-icon">${screen.icon}</span>
    <span>${screen.label}</span>
  </button>`;
}

function renderNav(activeId) {
  navBar.innerHTML = SCREENS.map((s) => navItemHtml(s, s.id === activeId)).join("");
  navBar.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-nav");
      if (id === currentRoute().screen) {
        // Tapping the tab you're on scrolls back to the top, like a native tab bar.
        if (window.scrollY > 4) window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        return;
      }
      haptic(5);
      navigate(id);
    });
  });
}

let viewEnterTimer = null;
let firstDraw = true;
let shownScreen = null;

// animate: a gentle fade-in when you move to another tab (never when a screen just refreshes in place).
function renderScreen(route, animate = true) {
  const screen = SCREENS.find((s) => s.id === route.screen) || SCREENS[0];
  // Coming back to the app from the background: it appears exactly as it was, with no entrance animation.
  if (firstDraw) { firstDraw = false; if (LAUNCH === "resume") animate = false; }
  // More always opens on its main list when you come back to it from another tab.
  if (animate && shownScreen === "more" && screen.id !== "more") resetMore();
  shownScreen = screen.id;
  renderNav(screen.id);
  if (animate) {
    view.classList.remove("view-enter");
    void view.offsetWidth; // restart the animation if you switch tabs quickly
    view.classList.add("view-enter");
    const appEl = document.getElementById("app");
    appEl.classList.remove("view-entering");
    void appEl.offsetWidth;
    appEl.classList.add("view-entering");
    clearTimeout(viewEnterTimer);
    viewEnterTimer = setTimeout(() => {
      view.classList.remove("view-enter");
      appEl.classList.remove("view-entering");
    }, 900);
  }
  try {
    screen.render(view);
  } catch (err) {
    console.error("DayFlow render error:", err);
    view.innerHTML = `<p class="empty-note">Something went wrong loading this screen. Try switching tabs and back.</p>`;
  }
  // The + button doesn't belong on More (its pages have their own Add buttons).
  fab.style.display = route.screen === "more" ? "none" : "";
  window.scrollTo(0, 0);
}

// Re-render in place (something changed underneath) without jumping back to the top.
function renderCurrentScreen() {
  const y = window.scrollY;
  renderScreen(currentRoute(), false);
  window.scrollTo(0, y);
}

// Ask the browser not to clear this app's data automatically (it may ignore the request).
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

// Remember where you were (tab, day, notebook, goal) so being closed in the background doesn't send you back to Today.
registerViewState("today", getTodaySelectedDate, setTodaySelectedDate);
registerViewState("calendar", getCalendarState, setCalendarState);
registerViewState("diary", getDiaryState, setDiaryState);
registerViewState("goals", getGoalsState, setGoalsState);
registerNoteState(notePageState);
// Home-screen shortcut (long-press the app icon): index.html?add=task|event|deadline|note opens that form straight away.
const quickAdd = (() => {
  try {
    const k = new URLSearchParams(window.location.search).get("add");
    if (!k) return null;
    history.replaceState(history.state, "", window.location.pathname + window.location.hash);
    return ["task", "event", "deadline", "note"].includes(k) ? k : null;
  } catch (e) { return null; }
})();
const savedNote = restoreUiEarly();
startSession();

startTextFieldGuard();
onRouteChange(renderScreen);
initRouter();

// Where you were scrolled to (the screen is already drawn at this point).
{ const y = takeScroll(); if (y) window.scrollTo(0, y); }

// Put back what was open: a note, or a half-filled form.
function restoreWhereLeft() {
  try {
    if (quickAdd) {
      if (quickAdd === "task") openTaskComposer();
      else if (quickAdd === "event") openEventComposer();
      else if (quickAdd === "deadline") openDeadlineComposer();
      else openNotePage();
      return;
    }
    if (savedNote && savedNote.id) {
      const note = store.getNotes().find((n) => n.id === savedNote.id);
      if (note) {
        openNotePage(note);
        const sc = document.getElementById("np-scroll");
        if (sc && savedNote.sc) sc.scrollTop = savedNote.sc;
        return;
      }
    }
    const draft = takeDraft();
    if (!draft) return;
    const a = draft.args || {};
    const find = (list) => (a.id ? list.find((x) => x.id === a.id) || null : null);
    if (a.id && !find(draft.kind === "task" ? store.getTasks() : draft.kind === "event" ? store.getEvents() : draft.kind === "deadline" ? store.getDeadlines() : store.getGoals())) return;
    if (draft.kind === "task") openTaskComposer(find(store.getTasks()), a.presetDate, a.presetLink, undefined, a.presetBlockId, a.presetGoalId);
    else if (draft.kind === "event") openEventComposer(find(store.getEvents()), a.presetDate, undefined, a.presetBlockId, a.presetGoalId);
    else if (draft.kind === "deadline") openDeadlineComposer(find(store.getDeadlines()), a.presetDate, undefined, a.presetBlockId, a.presetGoalId);
    else if (draft.kind === "goal") openGoalComposer(find(store.getGoals()));
    else return;
    applyDraft(draft);
  } catch (e) { console.error("DayFlow restore error:", e); }
}

// First screen is drawn: let the loading screen fade away.
{
  const splash = document.getElementById("splash");
  if (splash) {
    if (LAUNCH === "resume") splash.remove();
    else requestAnimationFrame(() => {
      splash.classList.add("splash-done");
      setTimeout(() => splash.remove(), 450);
    });
  }
}

fab.addEventListener("click", () => {
  const route = currentRoute();
  if (route.screen === "today") {
    openCreateMenu(getTodayCreatePresetDate());
  } else if (route.screen === "calendar") {
    // In a day view new items default to that day (never a past one); otherwise today.
    openCreateMenu(getCalendarCreatePresetDate());
  } else if (route.screen === "goals") {
    goalsFabAction();
  } else if (route.screen === "diary") {
    diaryFabAction();
  } else {
    openAddMenu();
  }
});

document.addEventListener("dayflow:refresh", renderCurrentScreen);

// ---- PWA install prompt ----
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.__dayflowInstallPrompt = e;
});
window.addEventListener("appinstalled", () => {
  window.__dayflowInstallPrompt = null;
});

// ---- Service worker ----
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const swUrl = new URL("./sw.js", document.baseURI).toString();
    navigator.serviceWorker.register(swUrl).catch((err) => {
      console.warn("DayFlow: service worker registration failed", err);
    });
  });
}

// Put back what was open (a note or a half-filled form) now, before the first frame, not after a delay.
restoreWhereLeft();

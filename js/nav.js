// The phone's back button / back swipe, in one place.
//
// Tabs never add history (changing tab is only ever done by tapping a tab), so back can't hop between tabs.
// Only things OPENED inside a tab add one history entry each: a window (sheet), the note page, and a tab's inner
// view (a day in Calendar, a goal in Goals/Diary, a section in More). Back closes the newest one; with none open,
// back leaves the app like any other app.
//
// An entry that is closed from the screen itself (✕, a "back" button) is marked stale and removed from the
// phone's history a moment later, unless something of the same kind opens straight away (then it is reused).

const stack = [];          // entries we added to history, oldest first: { kind, close, stale, pushed }
const pending = [];        // entries waiting to be added (see "activation" below)
let swallow = 0;           // history steps we took ourselves, whose popstate must be ignored
let swallowTimer = null;
let sweepTimer = null;
let locked = false;        // true while we unwind entries left over from before a reload

const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;

// Chrome skips history entries that a page adds before the person has touched it, so such entries
// (e.g. a note restored on launch) wait for the first tap before they are added.
function pushNow(e) {
  try { history.pushState({ df: stack.length + 1 }, "", location.href); } catch (err) { e.stale = true; return; }
  e.pushed = true;
  stack.push(e);
}
function flush() {
  if (locked || !activated()) return;
  while (pending.length) {
    const e = pending.shift();
    if (!e.stale) pushNow(e);
  }
}
["pointerup", "click", "keydown", "touchend"].forEach((t) => window.addEventListener(t, () => { if (pending.length) flush(); }, true));

function expectPop() {
  swallow++;
  clearTimeout(swallowTimer);
  swallowTimer = setTimeout(() => { swallow = 0; }, 700); // never let a missed event swallow a real back press
}

/** Add (or reuse) a history entry. `close` runs when the person presses back. */
export function claim(kind, close) {
  const top = stack[stack.length - 1];
  if (top && top.stale && top.kind === kind && !locked) { top.stale = false; top.close = close; return top; }
  const e = { kind, close, stale: false, pushed: false };
  if (locked || !activated()) pending.push(e); else pushNow(e);
  return e;
}

/** The thing was closed from the screen: its entry is no longer needed. */
export function release(e) {
  if (!e || e.stale) return;
  e.stale = true;
  e.close = null;
  clearTimeout(sweepTimer);
  sweepTimer = setTimeout(sweep, 0);
}

function sweep() {
  let n = 0;
  while (stack.length && stack[stack.length - 1].stale) { stack.pop(); n++; }
  if (!n) return;
  expectPop();
  try { history.go(-n); } catch (err) { swallow = Math.max(0, swallow - 1); }
}

window.addEventListener("popstate", () => {
  if (swallow) { swallow--; if (locked && !swallow) { locked = false; flush(); } return; }
  const e = stack.pop();
  if (!e) return;
  const wasStale = e.stale;
  e.stale = true;
  if (wasStale) { try { history.go(-1); } catch (err) { /* nothing earlier */ } return; } // an invisible step: keep going
  const c = e.close; e.close = null;
  if (c) c();
});

// After the browser restores a killed app, its old entries are still in the phone's history but we no longer
// know them. Step back over them (silently) so back works normally from here.
{
  const d = history.state && history.state.df;
  if (d) { locked = true; expectPop(); try { history.go(-d); } catch (err) { locked = false; swallow = 0; } setTimeout(() => { locked = false; flush(); }, 800); }
}

// ---- a tab's inner view (day, goal, More section) ----
let inner = null;
let innerFn = null;
/** Called by each tab's render: is something open inside this tab, and how does back close it? */
export function innerView(open, close) {
  innerFn = close;
  if (open) {
    if (!inner || inner.stale) inner = claim("inner", () => { inner = null; const f = innerFn; if (f) f(); });
  } else if (inner) {
    release(inner);
  }
}

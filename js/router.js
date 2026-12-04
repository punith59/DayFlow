// Which tab is showing. Changing tab only ever replaces the address (never adds a history step),
// so the phone's back gesture can't hop between tabs; only what is opened inside a tab can be backed out of (js/nav.js).
const listeners = [];

function parse(hash) {
  const [screen, ...rest] = String(hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  return { screen: screen || "today", params: rest };
}

let route = parse(window.location.hash);

export function onRouteChange(fn) {
  listeners.push(fn);
}

export function currentRoute() {
  return route;
}

function setAddress(r) {
  const h = `#/${[r.screen, ...r.params].join("/")}`;
  try { history.replaceState(history.state, "", h); } catch (e) { /* cosmetic only */ }
}

export function navigate(path) {
  route = parse(path);
  setAddress(route);
  listeners.forEach((fn) => fn(route));
}

/** Sets the tab without drawing it (used while restoring where you left off, before the first screen). */
export function setRoute(hash) {
  route = parse(hash);
  setAddress(route);
}

export function initRouter() {
  if (!window.location.hash) setAddress(route);
  listeners.forEach((fn) => fn(route));
}

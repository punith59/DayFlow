// A tiny tick on supported phones (Android Chrome). Silent elsewhere. Controlled by More → "Haptic feedback".
import { store } from "./store.js";

export function hapticsEnabled() {
  try { return store.getSettings().haptics !== false; } catch (e) { return true; }
}

export function haptic(ms = 8) {
  try {
    if (!navigator.vibrate || !hapticsEnabled()) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate(ms);
  } catch (e) { /* not supported */ }
}

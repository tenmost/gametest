// Full screen (v1.177.0, Dainis: "phones and iPads need full screen, I don't see it").
// One helper for the lobby ⛶ button and the in-raid ⛶ button. Works inside the game page's iframe
// (it has allow="fullscreen"). iPhones have no full screen for web pages: they get the
// "Add to Home Screen" tip instead (the page has a manifest + apple-mobile-web-app-capable).
const D = document as any;
const EL = () => document.documentElement as any;
export const fsSupported = () => !!((EL().requestFullscreen || EL().webkitRequestFullscreen) && (D.fullscreenEnabled || D.webkitFullscreenEnabled));
export const isFullscreen = () => !!(D.fullscreenElement || D.webkitFullscreenElement);
/** Opened from the iPhone/iPad home screen = already without browser bars. */
export const standalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as any).standalone === true;
const iOS = () => /iPhone|iPod/.test(navigator.userAgent) || (/iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Should a full-screen button be shown at all? (no on the home-screen app, which has no bars) */
export const fsUseful = () => !standalone() && (fsSupported() || iOS());
export const IOS_TIP = 'iPhone: tap Share (⬆) at the bottom of Safari, then "Add to Home Screen". Open the game from that icon — it fills the whole screen.';

/** Toggle full screen. `tip` shows a message when the browser can't do it (iPhone). */
export function toggleFullscreen(tip: (msg: string) => void) {
  if (!fsSupported()) { tip(iOS() ? IOS_TIP : "This browser can't go full screen."); return; }
  try {
    if (isFullscreen()) { const p = (D.exitFullscreen || D.webkitExitFullscreen).call(D); p?.catch?.(() => {}); return; }
    const p = (EL().requestFullscreen || EL().webkitRequestFullscreen).call(EL(), { navigationUI: 'hide' });
    p?.then?.(() => { try { (screen.orientation as any)?.lock?.('landscape').catch(() => {}); } catch { /* not allowed */ } });
    p?.catch?.(() => tip(iOS() ? IOS_TIP : 'Full screen was blocked — try the ⛶ Full screen button under the game.'));
  } catch { tip(iOS() ? IOS_TIP : "This browser can't go full screen."); }
}
/** Call `fn` whenever full screen turns on/off (to repaint the icon). */
export function onFullscreen(fn: () => void) { document.addEventListener('fullscreenchange', fn); document.addEventListener('webkitfullscreenchange', fn); }
export const FS_ICON = (on: boolean) => on
  ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6"/></svg>'
  : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg>';
export const PAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6.5" width="19" height="11" rx="5.5"/><path d="M7.5 10v4M5.5 12h4"/><circle cx="15.5" cy="11" r=".9" fill="currentColor"/><circle cx="17.8" cy="13.2" r=".9" fill="currentColor"/></svg>';

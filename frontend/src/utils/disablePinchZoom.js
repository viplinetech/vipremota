// Blocks pinch-to-zoom and the ctrl+wheel zoom gesture at the touch-event
// level, since iOS Safari has ignored `user-scalable=no`/`maximum-scale`
// in the viewport meta tag for pinch gestures since iOS 10 (a permanent
// Apple accessibility decision - the meta tag alone cannot disable it,
// confirmed live: Android respected it, iPhone Safari did not). This
// intercepts the actual multi-touch gesture before the browser's native
// zoom handles it, which Apple has NOT blocked, so it still works.
//
// Double-tap-to-zoom is separately handled by `touch-action: manipulation`
// in the global stylesheet; this only needs to stop pinch (2+ finger touch)
// and trackpad/mouse-wheel-with-ctrl zoom (common on iPads with a trackpad,
// and desktop browsers where a user ctrl+scrolls).
export function disablePinchZoom() {
  if (typeof window === 'undefined') return;

  const blockMultiTouch = (e) => {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  };
  const blockGesture = (e) => e.preventDefault();
  const blockCtrlWheel = (e) => { if (e.ctrlKey) e.preventDefault(); };

  document.addEventListener('touchmove', blockMultiTouch, { passive: false });
  // 'gesturestart'/'gesturechange'/'gestureend' are Safari-specific events
  // fired for pinch gestures - not a standard DOM API, but harmless to
  // register on browsers that don't support it (addEventListener no-ops).
  document.addEventListener('gesturestart', blockGesture, { passive: false });
  document.addEventListener('gesturechange', blockGesture, { passive: false });
  document.addEventListener('wheel', blockCtrlWheel, { passive: false });
}

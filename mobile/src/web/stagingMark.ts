import { isStagingWebHost } from '../lib/serverConfig';

// The staging web address looks just like production's Admin, so it says so
// everywhere (serverConfig.ts): the browser tab's title, an orange strip over
// the frame on a computer, and an orange STAGING pill in the corner of the app
// itself (a phone's browser has no frame). The pill lets taps through.
export function markStagingWeb(inFrameHost: boolean): void {
  if (!isStagingWebHost() || typeof document === 'undefined') return;
  const style = document.createElement('style');
  style.textContent = `
    .hound-staging-strip { position: fixed; top: 0; left: 0; right: 0; z-index: 10; padding: 4px 0; text-align: center;
      background: #f08a24; color: #161826; font: 700 12px/16px Inter, system-ui, -apple-system, sans-serif; letter-spacing: 0.08em; }
    .hound-staging-pill { position: fixed; left: 8px; bottom: 8px; z-index: 2147483647; pointer-events: none; padding: 2px 8px;
      border-radius: 999px; background: #f08a24; color: #161826; font: 800 11px/16px Inter, system-ui, -apple-system, sans-serif;
      letter-spacing: 0.08em; opacity: 0.92; }
  `;
  document.head.appendChild(style);
  const el = document.createElement('div');
  if (inFrameHost) {
    el.className = 'hound-staging-strip';
    el.textContent = 'STAGING DATABASE · not what people see · production is app.houndchallenge.net';
    document.title = 'STAGING · Hound';
  } else {
    el.className = 'hound-staging-pill';
    el.textContent = 'STAGING';
  }
  document.body.appendChild(el);
}

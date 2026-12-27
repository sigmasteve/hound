import { Platform } from 'react-native';

// Hound on the web (app.houndchallenge.net; Steve, Dec 2026). Hound is laid
// out for a phone, and its screens size themselves to the window, so on a
// computer it runs in a phone-width frame of itself: inside the frame the
// window is phone-sized and every screen lays out as it does on a phone.
// A phone, or a narrow window, runs it directly. Returns true when it made
// the frame (index.ts then doesn't start the app in this page).
const WIDE = 760;
const FRAME_W = 440;
// Admin, the sponsor reports and a challenge's page use the room (Steve, Dec
// 2026: "If there's a way to make it roomier on the web ... The entire admin
// can be refactored for web"; W1-W2 on the design canvas): while one is
// showing, the app inside asks for a wider frame (wideFrame.ts), and the
// frame narrows back to a phone when it's gone.
const MEDIUM_W = 860;
const WIDE_W = 1480;

export function frameOnWideScreen(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.self !== window.top || window.innerWidth < WIDE) return false;
  // Google's sign-in comes back to this page with the session in the
  // address: hand it to the frame, and keep it out of this one.
  const src = window.location.pathname + window.location.search + window.location.hash;
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  document.title = 'Hound';
  const style = document.createElement('style');
  style.textContent = `
    html, body { margin: 0; height: 100%; background: #0f0e17; }
    body { display: flex; align-items: center; justify-content: center; gap: 36px; font-family: Inter, system-ui, -apple-system, sans-serif; }
    .hound-frame { width: ${FRAME_W}px; height: min(940px, calc(100vh - 32px)); border: 0; border-radius: 28px; background: #16151f;
      box-shadow: 0 0 0 1px rgba(255,255,255,0.08), 0 24px 60px rgba(0,0,0,0.5); transition: width 0.22s ease, height 0.22s ease, border-radius 0.22s ease; }
    .hound-frame.medium { width: min(${MEDIUM_W}px, calc(100vw - 32px)); height: calc(100vh - 32px); border-radius: 18px; }
    .hound-frame.wide { width: min(${WIDE_W}px, calc(100vw - 32px)); height: calc(100vh - 32px); border-radius: 18px; }
    body.frame-roomy .hound-side { display: none; }
    .hound-side { width: 240px; color: #c9c5e6; font-size: 14px; line-height: 1.5; }
    .hound-side b { display: block; color: #f2f1f8; font-size: 20px; margin-bottom: 8px; }
    .hound-side a { color: #a99cff; }
    @media (max-width: 1000px) { .hound-side { display: none; } }
  `;
  document.head.appendChild(style);
  const root = document.getElementById('root');
  if (root) root.remove();
  const frame = document.createElement('iframe');
  frame.className = 'hound-frame';
  frame.title = 'Hound';
  frame.src = src;
  const side = document.createElement('div');
  side.className = 'hound-side';
  side.innerHTML =
    '<b>Hound on the web</b>Your challenges, boards and stats, as your phone last synced them. ' +
    'Steps, workouts and the 3D games are in the Hound app: ' +
    '<a href="https://houndchallenge.net/get" target="_blank" rel="noopener">get it here</a>.';
  document.body.appendChild(frame);
  document.body.appendChild(side);
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== frame.contentWindow) return;
    const d = e.data as { type?: string; size?: string } | null;
    if (!d || d.type !== 'hound-frame') return;
    const size = d.size === 'wide' || d.size === 'medium' ? d.size : 'phone';
    frame.classList.toggle('wide', size === 'wide');
    frame.classList.toggle('medium', size === 'medium');
    document.body.classList.toggle('frame-roomy', size !== 'phone');
  });
  return true;
}

import { AppState } from 'react-native';

// A new account's first open of Today, straight from the welcome wizard
// (Steve, Dec 2026, after watching someone set up: "it showed all the
// guided flows at the same time. It took forever to get to the Today
// screen ... First experience matters and has to be a LOT faster"). For
// that open Today shows itself and the three-step tour only: no pop-ups
// (they become toasts), no Try this (the wizard just picked their Globals),
// no Move board check-in, no notifications card, no What's new tours. They
// all come back from the next open (Hound back to the front, or a start).
let fresh = false;
let wentAway = false;

AppState.addEventListener('change', (state) => {
  if (state === 'background') wentAway = true;
  else if (state === 'active' && wentAway) {
    wentAway = false;
    fresh = false;
  }
});

// The wizard's last page, or Today finding the first tour still to show.
export function markFreshStart(): void {
  fresh = true;
}

export function isFreshStart(): boolean {
  return fresh;
}

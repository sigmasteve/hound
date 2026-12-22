import type React from 'react';
import { createPortal } from 'react-dom';

// On the web, an Admin card opened from the grid is drawn in the pane beside
// it (W1-W2 on the design canvas): the pane is a View whose DOM node Admin
// hands down, and the card's own content is rendered into it, so it keeps
// Admin's theme and every context it's under.
export function AdminPortal({ target, children }: { target: unknown; children: React.ReactNode }): React.ReactElement | null {
  if (!target || typeof (target as HTMLElement).appendChild !== 'function') return null;
  return createPortal(children, target as HTMLElement);
}

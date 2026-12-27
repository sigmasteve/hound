import type React from 'react';

// On a phone nothing is drawn beside the list (see adminPortal.web.tsx, which
// the web build picks instead): AdminFold opens in place there.
export function AdminPortal(_: { target: unknown; children: React.ReactNode }): React.ReactElement | null {
  return null;
}

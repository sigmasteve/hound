// react-dom ships with Expo's web build but without its types; Admin's pane on
// the web (components/adminPortal.web.tsx) needs only createPortal.
declare module 'react-dom' {
  import type { ReactNode, ReactPortal } from 'react';
  export function createPortal(children: ReactNode, container: Element | DocumentFragment): ReactPortal;
}

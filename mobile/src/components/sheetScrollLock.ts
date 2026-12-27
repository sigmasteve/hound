import { createContext, useContext } from 'react';

// A control inside a sheet that drags up and down (a time wheel) holds the
// sheet still while a finger is on it: TileSheet stops its own scrolling
// while any child holds it. On an iPhone the sheet's scroll view took the
// drag instead of the fasting time wheels (Steve, Dec 2026: "I couldn't
// move time"), so the wheels drag themselves and hold the sheet.
export const SheetScrollLock = createContext<(on: boolean) => void>(() => {});

export const useSheetScrollLock = () => useContext(SheetScrollLock);

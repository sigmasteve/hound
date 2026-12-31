import React, { createContext, useContext, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { mockProvider } from "./mockProvider";
import { webProvider } from "./webProvider";
import { resolveHealthProvider } from "./index";
import type { HealthProvider } from "./types";

// On the web, never the sample data, not even for a moment.
const FIRST = Platform.OS === "web" ? webProvider : mockProvider;
const HealthProviderContext = createContext<HealthProvider>(FIRST);

export function HealthDataProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [provider, setProvider] = useState<HealthProvider>(FIRST);

  useEffect(() => {
    let cancelled = false;
    resolveHealthProvider().then((p) => {
      if (!cancelled) setProvider(p);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // No Health Connect yet (noHealthConnect.ts): look again each time Hound
  // comes back to the front, so installing it from Google Play and coming
  // back is all it takes.
  useEffect(() => {
    if (!provider.missing) return;
    let cancelled = false;
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      resolveHealthProvider().then((p) => {
        if (!cancelled && !p.missing) setProvider(p);
      });
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [provider]);

  return (
    <HealthProviderContext.Provider value={provider}>
      {children}
    </HealthProviderContext.Provider>
  );
}

export function useHealthProvider(): HealthProvider {
  return useContext(HealthProviderContext);
}

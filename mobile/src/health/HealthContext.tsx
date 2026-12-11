import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { mockProvider } from './mockProvider';
import { webProvider } from './webProvider';
import { resolveHealthProvider } from './index';
import type { HealthProvider } from './types';

// On the web, never the sample data, not even for a moment.
const FIRST = Platform.OS === 'web' ? webProvider : mockProvider;
const HealthProviderContext = createContext<HealthProvider>(FIRST);

export function HealthDataProvider({ children }: { children: React.ReactNode }) {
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

  return <HealthProviderContext.Provider value={provider}>{children}</HealthProviderContext.Provider>;
}

export function useHealthProvider(): HealthProvider {
  return useContext(HealthProviderContext);
}

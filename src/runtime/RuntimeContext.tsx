import React, { createContext, useContext, useEffect, useState } from 'react';
import { appRuntime } from './appRuntime';
import { AppRuntime } from './runtime';
import { Tenant } from '../api/tenantScope';

const RuntimeContext = createContext<AppRuntime | null>(appRuntime);

/** Tests and stories provide their own runtime; the app uses the process-wide one. */
export function RuntimeProvider({ runtime, children }: { runtime: AppRuntime | null; children: React.ReactNode }) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>;
}

/** The runtime, or `null` when the build has no API configured (screens show a configuration notice). */
export function useOptionalRuntime(): AppRuntime | null {
  return useContext(RuntimeContext);
}

export function useRuntime(): AppRuntime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('API is not configured for this build');
  return runtime;
}

/** The selected organization; screens re-render when it changes. */
export function useSelectedTenant(): Tenant | null {
  const runtime = useOptionalRuntime();
  const [tenant, setTenant] = useState(() => runtime?.tenant.current() ?? null);
  useEffect(() => {
    if (!runtime) return undefined;
    setTenant(runtime.tenant.current());
    return runtime.tenant.subscribe(setTenant);
  }, [runtime]);
  return tenant;
}

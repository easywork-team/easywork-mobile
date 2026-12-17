import { createContext, useContext } from 'react';
import { Tenant, TenantScope } from '../api/tenantScope';
import { CurrentUser } from '../api/users';

/** The signed-in person in their selected organization, shared by every role screen. */
export type Workspace = {
  user: CurrentUser;
  tenant: Tenant;
  /** Tenant-scoped requests (`X-Organization-Id` of `tenant`). */
  api: TenantScope;
  /** Re-reads `/users/me` (after a profile or payment change) and returns the fresh user. */
  reloadUser: () => Promise<CurrentUser | undefined>;
  /** Opens the organization selector (only offered with more than one membership). */
  switchOrganization: () => void;
  /** Asks for confirmation, then signs out and returns to the login screen. */
  signOut: () => void;
};

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('useWorkspace must be used inside the signed-in workspace');
  return workspace;
}

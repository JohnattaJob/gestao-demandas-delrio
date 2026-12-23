type Viewer = {
  id: string;
  active: boolean;
  role: string;
  settings_access?: boolean;
};

export function canOpenSettings(viewer: Viewer | null, sessionId?: string): boolean {
  return !!viewer && viewer.id === sessionId && viewer.active === true &&
    (viewer.role === "admin" || viewer.settings_access === true);
}

export function currentProfile<T extends Viewer>(viewer: T | null, sessionId?: string): T | null {
  return sessionId && viewer?.id === sessionId && viewer.active === true ? viewer : null;
}

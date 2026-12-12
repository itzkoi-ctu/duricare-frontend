/**
 * Coordinates single active mutation ownership across standalone `/care` and inline chat hosts,
 * plus exact scoped recovery storage key helpers for two-tab synchronization.
 */
let activeCareOwnerId: string | null = null;
const ownerListeners = new Set<() => void>();

function notifyOwnerListeners(): void {
  for (const listener of ownerListeners) {
    try {
      listener();
    } catch {
      // Non-blocking UI notification listener
    }
  }
}

export function claimCareWorkflowOwner(ownerId: string): boolean {
  if (!ownerId) return false;
  if (activeCareOwnerId === null || activeCareOwnerId === ownerId) {
    if (activeCareOwnerId !== ownerId) {
      activeCareOwnerId = ownerId;
      notifyOwnerListeners();
    }
    return true;
  }
  return false;
}

export function releaseCareWorkflowOwner(ownerId: string): void {
  if (activeCareOwnerId === ownerId) {
    activeCareOwnerId = null;
    notifyOwnerListeners();
  }
}

export function getActiveCareWorkflowOwner(): string | null {
  return activeCareOwnerId;
}

export function subscribeCareWorkflowOwner(listener: () => void): () => void {
  ownerListeners.add(listener);
  return () => {
    ownerListeners.delete(listener);
  };
}

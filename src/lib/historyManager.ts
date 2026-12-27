import type { NavTab } from '../types';

export interface HistoryStatePayload {
  sikha: true;
  kind: 'tab' | 'overlay';
  tab: NavTab;
  overlayId?: string;
  ts: number;
}

interface OverlayEntry {
  id: string;
  onClose: () => void;
  /** True while this overlay owns a pushed entry on the browser history stack. */
  historyPushed: boolean;
}

const overlayStack: OverlayEntry[] = [];
let currentTab: NavTab = 'dashboard';
let onTabRestoreCb: ((tab: NavTab) => void) | null = null;
let listenerAttached = false;
let ignorePopCount = 0;

function makeState(kind: 'tab' | 'overlay', tab: NavTab, overlayId?: string): HistoryStatePayload {
  return {
    sikha: true,
    kind,
    tab,
    overlayId,
    ts: Date.now(),
  };
}

function isSikhaState(state: unknown): state is HistoryStatePayload {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>).sikha === true &&
    typeof (state as Record<string, unknown>).tab === 'string'
  );
}

function handlePopState(event: PopStateEvent): void {
  // Ignore popstate events triggered by our own programmatic history.back() cleanup
  if (ignorePopCount > 0) {
    ignorePopCount -= 1;
    return;
  }

  // 1. Always close the top-most open overlay (modal / popup / sidebar / sub-tab) first
  if (overlayStack.length > 0) {
    const top = overlayStack.pop()!;
    top.historyPushed = false;
    top.onClose();
    return;
  }

  // 2. Otherwise restore the tab stored in browser history
  const state = event.state;
  if (isSikhaState(state) && state.kind === 'tab') {
    currentTab = state.tab;
    onTabRestoreCb?.(state.tab);
    return;
  }

  // 3. Safety fallback: if user somehow popped off a sub-page with no state, return to Beranda first
  if (currentTab !== 'dashboard') {
    currentTab = 'dashboard';
    try {
      window.history.replaceState(makeState('tab', 'dashboard'), '', window.location.href);
    } catch {
      // ignore history errors
    }
    onTabRestoreCb?.('dashboard');
  }
  // 4. Already at Beranda ('dashboard') with zero overlays open → allow browser to exit naturally
}

/**
 * Initialize the single global popstate listener and seed the base Beranda state.
 */
export function initHistoryNavigation(
  initialTab: NavTab,
  onTabRestore: (tab: NavTab) => void
): () => void {
  currentTab = initialTab;
  onTabRestoreCb = onTabRestore;

  try {
    if (!isSikhaState(window.history.state)) {
      window.history.replaceState(makeState('tab', initialTab), '', window.location.href);
    }
  } catch {
    // ignore history errors
  }

  if (!listenerAttached) {
    window.addEventListener('popstate', handlePopState);
    listenerAttached = true;
  }

  return () => {
    if (onTabRestoreCb === onTabRestore) {
      onTabRestoreCb = null;
    }
    if (listenerAttached) {
      window.removeEventListener('popstate', handlePopState);
      listenerAttached = false;
    }
  };
}

/**
 * Reset history cleanly to Beranda (e.g., on login/logout).
 */
export function resetHistoryToTab(tab: NavTab): void {
  // Drop any stale overlays without firing history.back()
  while (overlayStack.length > 0) {
    const entry = overlayStack.pop()!;
    entry.historyPushed = false;
  }
  currentTab = tab;
  try {
    window.history.replaceState(makeState('tab', tab), '', window.location.href);
  } catch {
    // ignore history errors
  }
}

/**
 * Push a tab navigation into browser history.
 * Automatically consumes any open navigation overlay (mobile drawer / notif popover)
 * so switching pages from a drawer never causes a race condition or double-back.
 */
export function pushTabHistory(nextTab: NavTab): void {
  // Silently consume any active overlays so we don't fire history.back() right before pushState
  let consumedOverlay = false;
  while (overlayStack.length > 0) {
    const top = overlayStack.pop()!;
    if (top.historyPushed) {
      top.historyPushed = false;
      consumedOverlay = true;
    }
  }

  if (nextTab === currentTab) {
    // If user picked the exact same tab from the drawer/popover, clean up its history entry
    if (consumedOverlay) {
      ignorePopCount += 1;
      try {
        window.history.back();
      } catch {
        ignorePopCount = Math.max(0, ignorePopCount - 1);
      }
    }
    return;
  }

  currentTab = nextTab;

  try {
    if (consumedOverlay) {
      // Replace the drawer/popover history entry with the new tab entry (no extra back step!)
      window.history.replaceState(makeState('tab', nextTab), '', window.location.href);
    } else {
      window.history.pushState(makeState('tab', nextTab), '', window.location.href);
    }
  } catch {
    // ignore history errors
  }
}

/**
 * Register an open modal, popup, drawer, dialog, or sub-view with the global history stack.
 * Returns an unregister function to call when the overlay closes or unmounts.
 */
export function registerOverlayHistory(id: string, onClose: () => void): () => void {
  const entry: OverlayEntry = {
    id,
    onClose,
    historyPushed: true,
  };
  overlayStack.push(entry);

  try {
    window.history.pushState(makeState('overlay', currentTab, id), '', window.location.href);
  } catch {
    entry.historyPushed = false;
  }

  return () => {
    const idx = overlayStack.indexOf(entry);
    if (idx === -1) {
      // Already popped via popstate or consumed by tab navigation
      return;
    }

    const wasTop = idx === overlayStack.length - 1;
    overlayStack.splice(idx, 1);

    if (entry.historyPushed) {
      entry.historyPushed = false;
      // Only pop browser history programmatically if this overlay is still the top-most pushed entry
      if (wasTop) {
        ignorePopCount += 1;
        try {
          window.history.back();
        } catch {
          ignorePopCount = Math.max(0, ignorePopCount - 1);
        }
      }
    }
  };
}

/**
 * Programmatically request a Back step (can be used by in-app "Kembali" buttons
 * so UI Back and hardware Back stay 100% synchronized).
 */
export function navigateHistoryBack(): void {
  window.history.back();
}

import { useEffect, useRef } from 'react';
import { registerOverlayHistory } from '../lib/historyManager';

/**
 * Registers a modal, popup, dialog, sidebar drawer, or sub-tab view with the
 * centralized Browser History API stack so pressing the hardware/browser Back
 * button closes it first before navigating away or exiting the app.
 *
 * Uses a ref for `onClose` so inline callbacks never push duplicate history entries.
 */
export function useHistoryOverlay(
  isOpen: boolean,
  onClose: () => void,
  overlayId: string
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerOverlayHistory(overlayId, () => {
      onCloseRef.current();
    });
  }, [isOpen, overlayId]);
}

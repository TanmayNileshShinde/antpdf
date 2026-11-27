'use client';

import { useEffect, useRef } from 'react';

/**
 * Triggers `onSubmit` on Cmd+Enter (macOS) or Ctrl+Enter when `enabled` is true.
 */
export function useSubmitShortcut(enabled: boolean, onSubmit: () => void) {
  const onSubmitRef = useRef(onSubmit);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        onSubmitRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

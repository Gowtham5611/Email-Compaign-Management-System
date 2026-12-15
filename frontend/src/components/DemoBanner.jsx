import React from 'react';
import { FlaskConical, Loader2 } from 'lucide-react';
import { useUi } from '../context/UiContext';

export function DemoBanner() {
  const { demoMode } = useUi();
  if (!demoMode) return null;

  return (
    <div
      role="note"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-200 px-4 py-2.5 text-xs sm:text-sm"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-center font-medium">
        <FlaskConical className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <span>Demo Mode active: campaign sends and SMTP checks are simulated — no real emails are sent.</span>
      </div>
    </div>
  );
}

export function ServerWakingBanner() {
  const { serverWaking } = useUi();
  if (!serverWaking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-sky-50 border-b border-sky-200 text-sky-900 dark:bg-sky-500/10 dark:border-sky-500/20 dark:text-sky-200 px-4 py-2 text-xs"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 font-medium">
        <Loader2 className="w-4 h-4 shrink-0 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
        <span>The server may be waking up — first response after inactivity can take a few seconds...</span>
      </div>
    </div>
  );
}

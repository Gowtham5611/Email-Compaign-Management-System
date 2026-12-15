import React from 'react';

export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading page content">
      <div className="h-24 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-32 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
        <div className="h-32 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
        <div className="h-32 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
      </div>
      <div className="h-64 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
    </div>
  );
}

export function CardGridSkeleton({ count = 3 }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="h-52 rounded-2xl bg-slate-200/80 dark:bg-slate-800/70" />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-14 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
      ))}
    </div>
  );
}

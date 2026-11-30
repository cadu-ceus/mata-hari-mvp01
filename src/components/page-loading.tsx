/** Instant placeholder shown while a workspace page loads its data on the server. */
export function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="space-y-2">
        <div className="h-4 w-40 rounded bg-surface-2" />
        <div className="h-7 w-72 rounded bg-surface-2" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 rounded-xl border border-border bg-surface-2" />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-border bg-surface-2" />
    </div>
  );
}

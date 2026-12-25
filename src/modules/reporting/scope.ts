/** Pure scope helpers for dashboard figures (no database access). */

/** "all" = whole institution; otherwise the branches the figure covers (may be empty). */
export type KpiScope = "all" | readonly string[];

/** Narrows a figure to one branch (the dashboard filter), keeping it empty if out of scope. */
export function narrowScope(scope: KpiScope | null, branchId: string | null): KpiScope | null {
  if (!scope || !branchId) return scope;
  if (scope === "all") return [branchId];
  return scope.includes(branchId) ? [branchId] : [];
}

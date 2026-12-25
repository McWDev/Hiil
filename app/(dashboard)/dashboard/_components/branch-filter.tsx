"use client";

import Form from "next/form";
import { Building2 } from "lucide-react";

type Option = { id: string; code: string; name: string; suspended: boolean };

/**
 * Narrows the dashboard to one branch via ?branch=. Changing the select submits;
 * the button keeps it usable without JavaScript. The server re-checks the choice.
 */
export function BranchFilter({ options, selected }: { options: Option[]; selected: string | null }) {
  return (
    <Form action="/dashboard" className="flex flex-wrap items-center gap-2" aria-label="Filter the dashboard by branch">
      <label htmlFor="branch-filter" className="flex items-center gap-1.5 text-sm text-slate-600">
        <Building2 aria-hidden className="h-4 w-4 text-sky-600" /> Showing
      </label>
      <select
        id="branch-filter"
        name="branch"
        defaultValue={selected ?? ""}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-200 focus:outline-none"
      >
        <option value="">All branches</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} ({o.code}){o.suspended ? " · suspended" : ""}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-sky-50">
        Apply
      </button>
    </Form>
  );
}

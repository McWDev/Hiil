import Link from "next/link";
import { ArrowLeft, ShieldX } from "lucide-react";

/** Rendered (HTTP 403) when a page or action calls forbidden(): signed in, but not allowed. */
export default function Forbidden() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-12">
      <div className="max-w-md text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
          <ShieldX aria-hidden className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-xl font-semibold text-slate-900">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your role does not include this area. If you need it for your work, ask your branch administrator or the
          Main Center.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" /> Back to dashboard
        </Link>
      </div>
    </main>
  );
}

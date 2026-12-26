import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { getReceipt } from "@/src/modules/finance/queries";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, fmtMoney, isPaymentMethod } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { SuccessAlert } from "@/src/shared/ui/form";
import { PrintButton } from "@/app/(dashboard)/exams/_components/print-button";

export const metadata: Metadata = { title: "Receipt · HAMS" };

export default function ReceiptPage({ params, searchParams }: PageProps<"/finance/receipts/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <ReceiptView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ReceiptView({ params, searchParams }: { params: PageProps<"/finance/receipts/[id]">["params"]; searchParams: PageProps<"/finance/receipts/[id]">["searchParams"] }) {
  const access = await requireAccess();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const r = await getReceipt(access, id);
  if (!r) notFound();
  const cur = r.p.currency;
  const when = r.p.receivedAt.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: institution.timeZone });
  const voided = r.p.status !== "POSTED";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/finance/students/${r.student.id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
          <ArrowLeft aria-hidden className="h-4 w-4" /> {r.student.fullName}&apos;s account
        </Link>
        <PrintButton />
      </div>
      {sp.new && !voided && <div className="print:hidden"><SuccessAlert>Payment recorded. Print the receipt for the payer.</SuccessAlert></div>}

      <article className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hiil Aid · {r.branch.name}</p>
            {r.branch.address && <p className="text-xs text-slate-500">{r.branch.address}</p>}
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">Payment receipt</h1>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Receipt number</p>
            <p className="font-mono text-lg font-semibold text-slate-900">{r.p.receiptNumber}</p>
            <p className="text-xs text-slate-500">{when}</p>
          </div>
        </header>

        {voided && (
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
            {PAYMENT_STATUS_LABEL[r.p.status].toUpperCase()}{r.p.reversalReason ? `: ${r.p.reversalReason}` : ""}. This receipt is no longer valid.
          </p>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Received from (student)</dt>
            <dd className="font-medium text-slate-900">{r.student.fullName}</dd>
            <dd className="font-mono text-xs text-slate-600">{r.student.studentNumber}</dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-slate-500">Paid by</dt>
            <dd className="font-medium text-slate-900">{isPaymentMethod(r.p.method) ? PAYMENT_METHOD_LABEL[r.p.method] : r.p.method}</dd>
            {r.p.reference && <dd className="text-xs text-slate-600">Ref {r.p.reference}</dd>}
          </div>
        </dl>

        <table className="mt-5 w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs text-slate-500">
            <tr>
              <th scope="col" className="py-2 font-medium">For</th>
              <th scope="col" className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {r.lines.map((l, i) => (
              <tr key={i}>
                <td className="py-2 text-slate-800">{l.description ?? l.categoryName}</td>
                <td className="py-2 text-right tabular-nums text-slate-800">{fmtMoney(l.amountCents, cur)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300">
            <tr>
              <td className="py-2 font-semibold text-slate-900">Total paid</td>
              <td className="py-2 text-right text-lg font-semibold tabular-nums text-slate-900">{fmtMoney(r.amountCents, cur)}</td>
            </tr>
          </tfoot>
        </table>

        {r.p.note && <p className="mt-3 text-sm text-slate-600">Note: {r.p.note}</p>}
        <footer className="mt-8 flex justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <span>Received by {r.receivedByName ?? "—"}</span>
          <span>Signature ____________________</span>
        </footer>
      </article>
    </div>
  );
}

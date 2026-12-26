import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { ArrowLeft, Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { isoDayIn } from "@/src/modules/attendance/rules";
import { listFeeCategories, studentStatement, type StatementCharge } from "@/src/modules/finance/queries";
import { PAYMENT_METHOD_LABEL, fmtMoney, fromCents, isPaymentMethod } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { ActionForm } from "@/src/shared/ui/action-form";
import { DecisionForm } from "@/src/shared/ui/decision-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { Field, Select, fmtDay } from "@/app/(dashboard)/academics/_components/fields";
import {
  addChargeAction,
  cancelChargeAction,
  cancelWaiverAction,
  decideWaiverAction,
  discountAction,
  recordPaymentAction,
  requestWaiverAction,
  reversePaymentAction,
} from "../../actions";
import { PaymentForm } from "../../_components/payment-form";
import { ChargeBadge, PaymentBadge, WaiverBadge, fmtDate } from "../../_components/status";

export const metadata: Metadata = { title: "Student account · HAMS" };

const smallButton = `${secondaryButton} px-3 py-2`;
const CHARGE_LABELS = { feeCategoryId: "Fee", amount: "Amount", dueDate: "Due date", description: "Description" };

export default function StatementPage({ params }: PageProps<"/finance/students/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/finance" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Balances
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <StatementView params={params} />
      </Suspense>
    </div>
  );
}

async function StatementView({ params }: { params: PageProps<"/finance/students/[id]">["params"] }) {
  const access = await requireAccess();
  const { id } = await params;
  const st = await studentStatement(access, id);
  if (!st) notFound();
  const categories = st.canAddCharge ? await listFeeCategories({ activeOnly: true }) : [];
  const cur = st.currency;
  const today = isoDayIn(institution.timeZone);
  const open = st.charges.filter((c) => c.balance > 0 && c.branchCode === st.student.branch.code);
  const describe = new Map(st.charges.map((c) => [c.id, c.description]));

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              <Link href={`/students/${st.student.id}`} className="hover:text-sky-800">{st.student.fullName}</Link>
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              <span className="font-mono text-xs">{st.student.studentNumber}</span> · {st.student.branch.name}
              {st.student.status !== "ACTIVE" && ` · ${st.student.status.toLowerCase()}`}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-right">
            <div>
              <dt className="text-xs text-slate-500">Charged</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{fmtMoney(st.totals.charged, cur)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Paid</dt>
              <dd className="font-semibold tabular-nums text-emerald-800">{fmtMoney(st.totals.paid, cur)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Balance</dt>
              <dd className={`text-lg font-semibold tabular-nums ${st.totals.balance > 0 ? "text-amber-800" : "text-slate-900"}`}>{fmtMoney(st.totals.balance, cur)}</dd>
            </div>
          </dl>
        </div>
      </section>

      {st.canRecordPayment && (
        <section aria-labelledby="take-payment" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="take-payment" className="mb-3 font-semibold text-slate-900">Take a payment</h2>
          {st.totals.payable === 0 ? (
            <p className="flex items-start gap-2 text-sm text-slate-600">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" /> Nothing is due in {st.student.branch.name}.
            </p>
          ) : (
            <PaymentForm
              action={recordPaymentAction.bind(null, st.student.id)}
              charges={open.map((c) => ({ id: c.id, description: c.description, dueDate: c.dueDate, balance: c.balance }))}
              payable={st.totals.payable}
              currency={cur}
              idempotencyKey={randomUUID()}
              today={today}
            />
          )}
        </section>
      )}

      <section aria-labelledby="charges-heading" className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id="charges-heading" className="font-semibold text-slate-900">Charges</h2>
        </div>
        {st.charges.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">No charges yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {st.charges.map((c) => (
              <ChargeRow key={c.id} c={c} currency={cur} me={access.user.id} />
            ))}
          </ul>
        )}
        {st.canAddCharge && (
          <details className="border-t border-slate-100 px-5 py-4 sm:px-6">
            <summary className="cursor-pointer text-sm font-medium text-sky-800">Add a one-off charge</summary>
            <div className="mt-3">
              {categories.length === 0 ? (
                <p className="text-sm text-slate-600">Main Center must add fee categories first.</p>
              ) : (
                <ActionForm action={addChargeAction.bind(null, st.student.id)} submitLabel="Add charge" labels={CHARGE_LABELS} resetOnSuccess inline>
                  <Select id="charge-cat" label="Fee" name="feeCategoryId" required placeholder="Choose…" options={categories.map((k) => ({ value: k.id, label: k.name }))} />
                  <Field id="charge-amount" label={`Amount (${cur})`} name="amount" inputMode="decimal" required className="w-36" />
                  <Field id="charge-due" label="Due date" name="dueDate" type="date" className="w-44" />
                  <Field id="charge-desc" label="Description" name="description" maxLength={200} placeholder="Optional, e.g. Lost library book" className="min-w-52 flex-1" />
                </ActionForm>
              )}
            </div>
          </details>
        )}
      </section>

      <section aria-labelledby="payments-heading" className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id="payments-heading" className="font-semibold text-slate-900">Payments</h2>
        </div>
        {st.payments.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {st.payments.map((p) => (
              <li key={p.id} className="px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <Link href={`/finance/receipts/${p.id}`} className="font-mono font-medium text-sky-800 underline-offset-2 hover:underline">{p.receiptNumber}</Link>{" "}
                    <PaymentBadge status={p.status} />
                    <span className="block text-xs text-slate-500">
                      {fmtDate(p.receivedAt)} · {isPaymentMethod(p.method) ? PAYMENT_METHOD_LABEL[p.method] : p.method}
                      {p.reference && ` · ref ${p.reference}`}
                      {p.receivedByName && ` · by ${p.receivedByName}`}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {p.allocations.map((a) => `${describe.get(a.chargeId) ?? "Charge"} ${fmtMoney(a.amount, cur)}`).join(" · ")}
                    </span>
                    {p.reversalReason && <span className="block text-xs text-slate-600">Reason: {p.reversalReason}</span>}
                  </span>
                  <span className={`font-semibold tabular-nums ${p.status === "POSTED" ? "text-slate-900" : "text-slate-400 line-through"}`}>{fmtMoney(p.amount, cur)}</span>
                </div>
                {p.canReverse && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Reverse or refund</summary>
                    <div className="mt-2 max-w-xl">
                      <DecisionForm
                        submit={reversePaymentAction.bind(null, p.id)}
                        group={`reverse-${p.id}`}
                        actions={[
                          { action: "reverse", label: "Reverse (recorded by mistake)", explain: "The payment stays on record as reversed and no longer counts. The charges it paid become due again.", reasonRequired: true },
                          { action: "refund", label: "Refund (money given back)", explain: "The payment stays on record as refunded and no longer counts. The charges it paid become due again.", reasonRequired: true },
                        ]}
                      />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function ChargeRow({ c, currency, me }: { c: StatementCharge; currency: string; me: string }) {
  const pending = c.waivers.find((w) => w.status === "PENDING");
  const live = c.status !== "CANCELLED";
  return (
    <li className="px-5 py-3.5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
        <span>
          <span className="font-medium text-slate-900">{c.description}</span> <ChargeBadge status={c.status} />
          <span className="block text-xs text-slate-500">
            {c.categoryCode} · {c.branchCode}
            {c.dueDate && ` · due ${fmtDay(c.dueDate)}`}
          </span>
          {c.discount > 0 && <span className="block text-xs text-slate-600">Discount {fmtMoney(c.discount, currency)}{c.discountReason && `: ${c.discountReason}`}</span>}
          {c.waived > 0 && <span className="block text-xs text-slate-600">Waived {fmtMoney(c.waived, currency)}</span>}
          {c.cancelReason && <span className="block text-xs text-slate-600">Cancelled: {c.cancelReason}</span>}
        </span>
        <span className="text-right tabular-nums">
          <span className={live ? "text-slate-700" : "text-slate-400 line-through"}>{fmtMoney(c.amount, currency)}</span>
          {live && c.paid > 0 && <span className="block text-xs text-emerald-800">paid {fmtMoney(c.paid, currency)}</span>}
          {live && <span className={`block font-semibold ${c.balance > 0 ? "text-amber-800" : "text-slate-900"}`}>{c.balance > 0 ? `${fmtMoney(c.balance, currency)} due` : "nothing due"}</span>}
        </span>
      </div>

      {c.waivers.map((w) => (
        <div key={w.id} className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <WaiverBadge status={w.status} /> Waive {fmtMoney(w.amount, currency)}: {w.reason}
            {w.requestedByName && <span className="text-slate-500">· asked by {w.requestedByName}</span>}
            {w.decisionNote && <span className="text-slate-500">· {w.decisionNote}</span>}
          </div>
          {w.status === "PENDING" && (
            <div className="mt-2 max-w-xl space-y-2">
              {c.canApprove && w.requestedBy !== me && (
                <DecisionForm
                  submit={decideWaiverAction.bind(null, w.id)}
                  group={`waiver-${w.id}`}
                  actions={[
                    { action: "approve", label: "Approve waiver", explain: "The amount is taken off what the student owes.", reasonRequired: false },
                    { action: "reject", label: "Reject waiver", explain: "Nothing changes on the charge.", reasonRequired: true },
                  ]}
                />
              )}
              {c.canManage && (
                <ActionForm action={cancelWaiverAction.bind(null, w.id)} submitLabel="Withdraw request" buttonClass={smallButton} className="">
                  <span className="sr-only">Withdraw the waiver request</span>
                </ActionForm>
              )}
            </div>
          )}
        </div>
      ))}

      {c.canManage && live && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs font-medium text-sky-800">Discount, waiver or cancel</summary>
          <div className="mt-2 space-y-4">
            <ActionForm action={discountAction.bind(null, c.id)} submitLabel="Save discount" labels={{ amount: "Discount", reason: "Reason" }} buttonClass={smallButton} inline>
              <Field id={`disc-${c.id}`} label={`Discount (${currency})`} name="amount" inputMode="decimal" defaultValue={fromCents(c.discount)} className="w-36" />
              <Field id={`disc-${c.id}-why`} label="Reason" name="reason" maxLength={300} defaultValue={c.discountReason ?? ""} placeholder="e.g. Sibling discount" className="min-w-52 flex-1" />
            </ActionForm>
            {c.balance > 0 && !pending && (
              <ActionForm action={requestWaiverAction.bind(null, c.id)} submitLabel="Ask for a waiver" labels={{ amount: "Waiver", reason: "Reason" }} buttonClass={smallButton} resetOnSuccess inline>
                <Field id={`waive-${c.id}`} label={`Waive (${currency})`} name="amount" inputMode="decimal" defaultValue={fromCents(c.balance)} className="w-36" />
                <Field id={`waive-${c.id}-why`} label="Reason" name="reason" required maxLength={500} placeholder="Someone else must approve it" className="min-w-52 flex-1" />
              </ActionForm>
            )}
            {c.paid === 0 && !pending && (
              <div className="max-w-xl">
                <DecisionForm
                  submit={cancelChargeAction.bind(null, c.id)}
                  group={`cancel-${c.id}`}
                  actions={[{ action: "cancel", label: "Cancel charge", explain: "For a charge raised by mistake. It stays on record as cancelled.", reasonRequired: true }]}
                />
              </div>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

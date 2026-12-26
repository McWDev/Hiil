"use client";

import { startTransition, useActionState, useState } from "react";
import { LoaderCircle, Receipt } from "lucide-react";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, fmtMoney, fromCents, parseMoney } from "@/src/modules/finance/rules";
import type { ActionState } from "@/src/shared/ui/action-form";
import { ErrorAlert, FieldError, inputClass, primaryButton } from "@/src/shared/ui/form";

export type OpenCharge = { id: string; description: string; dueDate: string | null; balance: number };

/**
 * Take a payment. By default it settles the oldest charges first; "Choose charges"
 * lets the cashier split it. The key is fixed per form, so a double click posts once.
 */
export function PaymentForm({
  action,
  charges,
  payable,
  currency,
  idempotencyKey,
  today,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  charges: OpenCharge[];
  payable: number;
  currency: string;
  idempotencyKey: string;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {} as ActionState);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<string>("CASH");
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<Record<string, string>>({});
  const fe = state.fieldErrors ?? {};

  const typed = parseMoney(amount);
  const amountCents = typeof typed === "number" ? typed : 0;
  const partsCents = Object.values(parts).reduce((t, v) => {
    const m = parseMoney(v, { allowZero: true });
    return t + (typeof m === "number" ? m : 0);
  }, 0);

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        e.preventDefault(); // keep what was typed if the server refuses
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="pay-amount" className="mb-1.5 block text-sm font-medium text-slate-800">Amount ({currency})</label>
          <div className="flex gap-2">
            <input
              id="pay-amount"
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={fe.amount ? true : undefined}
              aria-describedby={fe.amount ? "pay-amount-error" : undefined}
              className={`${inputClass} w-40 tabular-nums`}
            />
            <button type="button" onClick={() => setAmount(fromCents(payable))} className="rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Pay all
            </button>
          </div>
          <FieldError id="pay-amount-error" errors={fe.amount} />
        </div>
        <div>
          <label htmlFor="pay-method" className="mb-1.5 block text-sm font-medium text-slate-800">Method</label>
          <select id="pay-method" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={`${inputClass} w-auto`}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>
            ))}
          </select>
        </div>
        <div className="min-w-48 flex-1">
          <label htmlFor="pay-ref" className="mb-1.5 block text-sm font-medium text-slate-800">
            Reference {method === "CASH" && <span className="font-normal text-slate-500">(optional)</span>}
          </label>
          <input id="pay-ref" name="reference" maxLength={120} required={method !== "CASH"} placeholder={method === "CASH" ? "" : "Transaction or cheque number"} className={inputClass}
            aria-invalid={fe.reference ? true : undefined} aria-describedby={fe.reference ? "pay-ref-error" : undefined} />
          <FieldError id="pay-ref-error" errors={fe.reference} />
        </div>
        <div>
          <label htmlFor="pay-date" className="mb-1.5 block text-sm font-medium text-slate-800">Date received</label>
          <input id="pay-date" name="receivedOn" type="date" defaultValue={today} max={today} className={`${inputClass} w-44`} />
          <FieldError id="pay-date-error" errors={fe.receivedOn} />
        </div>
      </div>
      <div>
        <label htmlFor="pay-note" className="mb-1.5 block text-sm font-medium text-slate-800">Note <span className="font-normal text-slate-500">(optional)</span></label>
        <input id="pay-note" name="note" maxLength={300} className={inputClass} />
      </div>

      <div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-sky-700" />
          Choose which charges this pays (otherwise the oldest are paid first)
        </label>
        {split && (
          <div className="mt-3 overflow-x-auto rounded-xl ring-1 ring-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Charge</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Balance</th>
                  <th scope="col" className="px-4 py-2 font-medium">Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {charges.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">
                      <label htmlFor={`alloc-${c.id}`} className="text-slate-900">{c.description}</label>
                      {c.dueDate && <span className="block text-xs text-slate-500">due {c.dueDate}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">{fmtMoney(c.balance, currency)}</td>
                    <td className="px-4 py-2">
                      <input
                        id={`alloc-${c.id}`}
                        name={`alloc:${c.id}`}
                        inputMode="decimal"
                        autoComplete="off"
                        value={parts[c.id] ?? ""}
                        onChange={(e) => setParts((p) => ({ ...p, [c.id]: e.target.value }))}
                        className={`${inputClass} w-32 tabular-nums`}
                      />
                      <FieldError id={`alloc-${c.id}-error`} errors={fe[`alloc:${c.id}`]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={`px-4 py-2 text-xs ${partsCents === amountCents ? "text-slate-500" : "text-amber-800"}`} aria-live="polite">
              Split {fmtMoney(partsCents, currency)} of {fmtMoney(amountCents, currency)}
            </p>
          </div>
        )}
      </div>

      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Receipt aria-hidden className="h-4 w-4" />} Record payment and print receipt
      </button>
    </form>
  );
}

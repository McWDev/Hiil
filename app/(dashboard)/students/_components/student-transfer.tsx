import { ArrowRightLeft } from "lucide-react";
import { can, type Access } from "@/src/modules/identity/rbac/policy";
import { listPlacementOptions } from "@/src/modules/academics/enrollments";
import {
  TRANSFER_STATUS_LABEL,
  canApproveTransfers,
  canRejectTransfers,
  canRequestTransfer,
  getStudentTransfers,
  listTransferDestinations,
} from "@/src/modules/students/transfers";
import type { BranchStatus, StudentStatus, TransferStatus } from "@/src/shared/db/schema";
import { ActionForm } from "@/src/shared/ui/action-form";
import { inputClass, secondaryButton } from "@/src/shared/ui/form";
import { Select } from "@/app/(dashboard)/academics/_components/fields";
import { approveTransferAction, cancelTransferAction, rejectTransferAction, requestTransferAction } from "../actions";

const TONE: Record<TransferStatus, string> = {
  PENDING: "bg-sky-50 text-sky-800 ring-sky-200",
  APPROVED: "bg-sky-50 text-sky-800 ring-sky-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REJECTED: "bg-amber-50 text-amber-800 ring-amber-200",
  CANCELLED: "bg-slate-100 text-slate-700 ring-slate-200",
};
const smallButton = `${secondaryButton} px-3 py-2`;
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function Reason({ id, label, required }: { id: string; label: string; required?: boolean }) {
  return (
    <div className="min-w-64 flex-1">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">
        {label} {!required && <span className="font-normal text-slate-500">(optional)</span>}
      </label>
      <textarea id={id} name="reason" rows={2} maxLength={1000} required={required} className={inputClass} />
    </div>
  );
}

/** Transfer to another branch (ST-07): request, Main Center decision, and the transfer history (ST-08). */
export async function StudentTransfer({
  access,
  studentId,
  studentStatus,
  branch,
}: {
  access: Access;
  studentId: string;
  studentStatus: StudentStatus;
  branch: { id: string; name: string; status: BranchStatus };
}) {
  const rows = await getStudentTransfers(studentId);
  const pending = rows.find((r) => r.status === "PENDING");
  const mayRequest = !pending && studentStatus === "ACTIVE" && canRequestTransfer(access, branch);
  const approve = !!pending && canApproveTransfers(access);
  const reject = !!pending && canRejectTransfers(access);
  const withdraw = !!pending && (can(access, "students.transfer.request", pending.fromBranchId) || approve);
  const [destinations, placements] = await Promise.all([
    mayRequest ? listTransferDestinations(branch.id) : Promise.resolve([]),
    approve && pending ? listPlacementOptions(pending.toBranchId) : Promise.resolve([]),
  ]);
  if (!mayRequest && rows.length === 0) return null;

  const placementOptions = placements.flatMap((o) =>
    o.terms.map((t) => ({
      value: `${o.classId}:${t.id}`,
      label: `${o.className} · ${t.name} ${o.yearName}${o.capacity !== null ? ` (${o.enrolled}/${o.capacity}${o.enrolled >= o.capacity ? ", full" : ""})` : ""}`,
    })),
  );

  return (
    <section aria-labelledby="transfer-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="transfer-heading" className="font-semibold text-slate-900">Transfer to another branch</h2>

      {pending && (
        <div className="mt-3 rounded-xl bg-sky-50 px-4 py-3 text-sm ring-1 ring-sky-100">
          <p className="flex items-center gap-2 font-medium text-sky-900">
            <ArrowRightLeft aria-hidden className="h-4 w-4" />
            {pending.fromBranchName} → {pending.toBranchName}
            <span className="font-normal text-slate-600">· waiting for Main Center</span>
          </p>
          <p className="mt-1 text-slate-700">Reason: {pending.reason}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Requested {fmt(pending.requestedAt)}{pending.requestedByName ? ` by ${pending.requestedByName}` : ""}
          </p>
        </div>
      )}

      {(approve || reject || withdraw) && pending && (
        <div className="mt-4 space-y-2">
          {approve && (
            <details name="transfer-decision" className="rounded-xl ring-1 ring-slate-200">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Approve and move the student</summary>
              <div className="border-t border-slate-100 p-4">
                <p className="mb-3 text-xs text-slate-500">
                  The student keeps the same record and number and moves to {pending.toBranchName} now. Their current class ends
                  (marked transferred). You can place them in a class of {pending.toBranchName} at the same time.
                </p>
                <ActionForm action={approveTransferAction.bind(null, pending.id)} submitLabel="Approve transfer" labels={{ placement: "New class", reason: "Note" }} buttonClass={smallButton}>
                  <Select id="transfer-placement" label="New class (optional)" name="placement" placeholder={placementOptions.length ? "Place later" : "No open classes there yet"} options={placementOptions} />
                  <Reason id="transfer-approve-note" label="Note" />
                </ActionForm>
              </div>
            </details>
          )}
          {reject && (
            <details name="transfer-decision" className="rounded-xl ring-1 ring-slate-200">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Reject</summary>
              <div className="border-t border-slate-100 p-4">
                <ActionForm action={rejectTransferAction.bind(null, pending.id)} submitLabel="Reject transfer" labels={{ reason: "Reason" }} buttonClass={smallButton}>
                  <Reason id="transfer-reject-reason" label="Reason" required />
                </ActionForm>
              </div>
            </details>
          )}
          {withdraw && (
            <ActionForm action={cancelTransferAction.bind(null, pending.id)} submitLabel="Withdraw request" buttonClass={smallButton} className="">
              <span className="sr-only">Withdraw the transfer request</span>
            </ActionForm>
          )}
        </div>
      )}

      {mayRequest && (
        <details className="mt-3 rounded-xl ring-1 ring-slate-200">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Request a transfer</summary>
          <div className="border-t border-slate-100 p-4">
            {destinations.length === 0 ? (
              <p className="text-sm text-slate-500">There is no other active branch to move to.</p>
            ) : (
              <>
                <p className="mb-3 text-xs text-slate-500">
                  Main Center decides. Until then the student stays at {branch.name}. Fees, attendance and results stay linked to the student.
                </p>
                <ActionForm action={requestTransferAction.bind(null, studentId)} submitLabel="Request transfer" labels={{ toBranchId: "Move to", reason: "Reason" }} buttonClass={smallButton} resetOnSuccess>
                  <Select id="transfer-to" label="Move to" name="toBranchId" required placeholder="Choose a branch…" options={destinations.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))} />
                  <Reason id="transfer-reason" label="Reason" required />
                </ActionForm>
              </>
            )}
          </div>
        </details>
      )}

      {rows.some((r) => r.status !== "PENDING") && (
        <>
          <h3 className="mt-6 text-sm font-medium text-slate-800">Transfer history</h3>
          <ol className="mt-2 divide-y divide-slate-100">
            {rows
              .filter((r) => r.status !== "PENDING")
              .map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                  <span className="text-slate-800">
                    {r.fromBranchName} → {r.toBranchName}
                    <span className="block text-xs text-slate-500">
                      Asked {fmt(r.requestedAt)}{r.requestedByName ? ` by ${r.requestedByName}` : ""} · {r.reason}
                    </span>
                    {r.decisionAt && (
                      <span className="block text-xs text-slate-500">
                        {TRANSFER_STATUS_LABEL[r.status]} {fmt(r.decisionAt)}{r.decisionByName ? ` by ${r.decisionByName}` : ""}
                        {r.decisionReason && r.decisionReason !== "Withdrawn" ? ` · ${r.decisionReason}` : ""}
                      </span>
                    )}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${TONE[r.status]}`}>{TRANSFER_STATUS_LABEL[r.status]}</span>
                </li>
              ))}
          </ol>
        </>
      )}
    </section>
  );
}

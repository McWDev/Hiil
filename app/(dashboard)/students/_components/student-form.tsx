"use client";

import { useActionState } from "react";
import { LoaderCircle, Save, TriangleAlert, UserPlus } from "lucide-react";
import { GENDERS, GENDER_LABEL } from "@/src/modules/students/rules";
import { ErrorAlert, FieldError, SuccessAlert, inputClass, primaryButton } from "@/src/shared/ui/form";
import type { StudentFormState } from "../actions";

export type StudentValues = Partial<Record<
  | "branchId"
  | "firstName"
  | "middleName"
  | "lastName"
  | "dateOfBirth"
  | "gender"
  | "phone"
  | "email"
  | "address"
  | "guardianName"
  | "guardianRelationship"
  | "guardianPhone"
  | "admissionDate",
  string | null
>>;

type BranchOption = { id: string; code: string; name: string };

/** Admission form (new) and profile form (edit). The owning branch is fixed after registration. */
export function StudentForm({
  action,
  mode,
  values = {},
  branches = [],
}: {
  action: (prev: StudentFormState, fd: FormData) => Promise<StudentFormState>;
  mode: "new" | "edit";
  values?: StudentValues;
  /** Branches the user may register in (new only). */
  branches?: BranchOption[];
}) {
  const [state, formAction, pending] = useActionState(action, {} as StudentFormState);
  const fe = state.fieldErrors ?? {};
  // After an error React has reset the form: refill it with what was submitted.
  const current: StudentValues = state.values ?? values;
  const field = (name: keyof StudentValues) => ({
    id: name,
    name,
    defaultValue: current[name] ?? "",
    "aria-invalid": fe[name] ? true : undefined,
    "aria-describedby": fe[name] ? `${name}-error` : undefined,
    className: inputClass,
  });
  const err = (name: keyof StudentValues) => <FieldError id={`${name}-error`} errors={fe[name]} />;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} noValidate className="space-y-6" key={JSON.stringify(current)}>
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}
      {state.duplicate && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert aria-hidden className="h-4 w-4 text-amber-600" />
            {state.duplicate.count === 1 ? "A student" : `${state.duplicate.count} students`} with the same name and date of
            birth {state.duplicate.count === 1 ? "is" : "are"} already registered
            {state.duplicate.inThisBranch ? " in this branch" : " in the institution"}.
          </p>
          {state.duplicate.visibleNumbers.length > 0 && (
            <p className="mt-1">Student number{state.duplicate.visibleNumbers.length > 1 ? "s" : ""}: {state.duplicate.visibleNumbers.join(", ")}</p>
          )}
          {state.duplicate.visibleNumbers.length < state.duplicate.count && (
            <p className="mt-1">Some are in other branches. Ask Main Center to check before registering a second record.</p>
          )}
          <label className="mt-3 flex items-center gap-2 font-medium">
            <input type="checkbox" name="confirmDuplicate" value="1" className="h-4 w-4 rounded border-amber-400 text-sky-700" />
            This is a different person. Register anyway.
          </label>
        </div>
      )}

      <Section title="Student">
        <div>
          <Label htmlFor="firstName">First name</Label>
          <input {...field("firstName")} required maxLength={100} autoComplete="off" />
          {err("firstName")}
        </div>
        <div>
          <Label htmlFor="middleName" optional>Middle name</Label>
          <input {...field("middleName")} maxLength={100} autoComplete="off" />
          {err("middleName")}
        </div>
        <div>
          <Label htmlFor="lastName">Last name</Label>
          <input {...field("lastName")} required maxLength={100} autoComplete="off" />
          {err("lastName")}
        </div>
        <div>
          <Label htmlFor="dateOfBirth">Date of birth</Label>
          <input {...field("dateOfBirth")} type="date" required max={today} />
          {err("dateOfBirth")}
        </div>
        <div>
          <Label htmlFor="gender">Gender</Label>
          <select {...field("gender")} required>
            <option value="">Choose…</option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>{GENDER_LABEL[g]}</option>
            ))}
          </select>
          {err("gender")}
        </div>
      </Section>

      <Section title="Contact">
        <div>
          <Label htmlFor="phone" optional>Phone</Label>
          <input {...field("phone")} type="tel" maxLength={40} placeholder="+252 …" />
          {err("phone")}
        </div>
        <div>
          <Label htmlFor="email" optional>Email</Label>
          <input {...field("email")} type="email" maxLength={255} />
          {err("email")}
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <Label htmlFor="address" optional>Home address</Label>
          <textarea {...field("address")} rows={2} maxLength={500} />
          {err("address")}
        </div>
      </Section>

      <Section title="Guardian">
        <div>
          <Label htmlFor="guardianName">Guardian name</Label>
          <input {...field("guardianName")} required maxLength={180} autoComplete="off" />
          {err("guardianName")}
        </div>
        <div>
          <Label htmlFor="guardianRelationship" optional>Relationship</Label>
          <input {...field("guardianRelationship")} maxLength={60} placeholder="e.g. Mother" />
          {err("guardianRelationship")}
        </div>
        <div>
          <Label htmlFor="guardianPhone">Guardian phone</Label>
          <input {...field("guardianPhone")} type="tel" required maxLength={40} placeholder="+252 …" />
          {err("guardianPhone")}
        </div>
      </Section>

      <Section title="Admission">
        {mode === "new" &&
          (branches.length === 1 ? (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-slate-800">Branch</span>
              <input type="hidden" name="branchId" value={branches[0]!.id} />
              <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800">{branches[0]!.name} ({branches[0]!.code})</p>
            </div>
          ) : (
            <div>
              <Label htmlFor="branchId">Branch</Label>
              <select {...field("branchId")} required>
                <option value="">Choose…</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
              {err("branchId")}
            </div>
          ))}
        <div>
          <Label htmlFor="admissionDate" optional>Admission date</Label>
          <input {...field("admissionDate")} type="date" />
          {err("admissionDate")}
        </div>
      </Section>

      <div className="flex justify-end border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? (
            <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
          ) : mode === "new" ? (
            <UserPlus aria-hidden className="h-4 w-4" />
          ) : (
            <Save aria-hidden className="h-4 w-4" />
          )}
          {pending ? "Saving…" : mode === "new" ? "Register student" : "Save profile"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold text-slate-900">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function Label({ htmlFor, optional, children }: { htmlFor: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-800">
      {children}
      {optional && <span className="ml-1.5 font-normal text-slate-500">(optional)</span>}
    </label>
  );
}

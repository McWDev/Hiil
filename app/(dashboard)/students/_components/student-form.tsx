"use client";

import { useActionState, useEffect, useState } from "react";
import { Camera, LoaderCircle, Save, TriangleAlert, UserPlus } from "lucide-react";
import {
  BLOOD_TYPES,
  BLOOD_TYPE_LABEL,
  EDUCATION_LEVELS,
  EDUCATION_LEVEL_LABEL,
  GENDERS,
  GENDER_LABEL,
  ORPHAN_STATUSES,
  ORPHAN_STATUS_LABEL,
  ageOn,
} from "@/src/modules/students/rules";
import { PHOTO_ACCEPT, PHOTO_MAX_BYTES } from "@/src/modules/students/photo";
import { ErrorAlert, FieldError, SuccessAlert, inputClass, primaryButton } from "@/src/shared/ui/form";
import type { StudentFormState } from "../actions";

export type StudentValues = Partial<Record<
  | "branchId"
  | "studentNumber"
  | "fullName"
  | "dateOfBirth"
  | "placeOfBirth"
  | "gender"
  | "bloodType"
  | "educationLevel"
  | "orphanStatus"
  | "previousSchool"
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
  hasPhoto = false,
  nextNumber,
}: {
  action: (prev: StudentFormState, fd: FormData) => Promise<StudentFormState>;
  mode: "new" | "edit";
  values?: StudentValues;
  /** Branches the user may register in (new only). */
  branches?: BranchOption[];
  /** Edit only: the student already has a photo (offers removing it). */
  hasPhoto?: boolean;
  /** New only: the Student ID the registration will get. */
  nextNumber?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {} as StudentFormState);
  const fe: Partial<Record<string, string[]>> = state.fieldErrors ?? {};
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
  const err = (name: keyof StudentValues | "photo") => <FieldError id={`${name}-error`} errors={fe[name]} />;
  const choices = (labels: Record<string, string>, values: readonly string[]) => (
    <>
      <option value="">Not recorded</option>
      {values.map((v) => (
        <option key={v} value={v}>{labels[v]}</option>
      ))}
    </>
  );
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
          <Label htmlFor="studentNumber">Student ID</Label>
          <input
            {...field("studentNumber")}
            defaultValue={current.studentNumber ?? nextNumber ?? ""}
            required
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. 2026-00001"
            aria-describedby={fe.studentNumber ? "studentNumber-error" : "studentNumber-hint"}
            className={`${inputClass} font-mono`}
          />
          {fe.studentNumber ? (
            err("studentNumber")
          ) : (
            <p id="studentNumber-hint" className="mt-1 text-xs text-slate-500">
              {mode === "new" && nextNumber ? `Suggested: ${nextNumber}. Type a different ID if you need to.` : "Must be unique. Letters, digits, - and /."}
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="fullName">Full name</Label>
          <input {...field("fullName")} required maxLength={200} autoComplete="off" placeholder="e.g. Hodan Ali Mohamed" />
          {err("fullName")}
        </div>
        <DateOfBirth field={field("dateOfBirth")} max={today} today={today} error={err("dateOfBirth")} />
        <div>
          <Label htmlFor="placeOfBirth" optional>Place of birth</Label>
          <input {...field("placeOfBirth")} maxLength={120} placeholder="e.g. Hargeisa" />
          {err("placeOfBirth")}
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
        <div>
          <Label htmlFor="bloodType" optional>Blood type</Label>
          <select {...field("bloodType")}>{choices(BLOOD_TYPE_LABEL, BLOOD_TYPES)}</select>
          {err("bloodType")}
        </div>
        <div>
          <Label htmlFor="orphanStatus" optional>Orphan status</Label>
          <select {...field("orphanStatus")}>{choices(ORPHAN_STATUS_LABEL, ORPHAN_STATUSES)}</select>
          {err("orphanStatus")}
        </div>
        <PhotoField hasPhoto={hasPhoto} error={err("photo")} invalid={!!fe.photo} />
      </Section>

      <Section title="Education">
        <div>
          <Label htmlFor="educationLevel" optional>Education level</Label>
          <select {...field("educationLevel")}>{choices(EDUCATION_LEVEL_LABEL, EDUCATION_LEVELS)}</select>
          {err("educationLevel")}
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="previousSchool" optional>Institution (previous school)</Label>
          <input {...field("previousSchool")} maxLength={200} placeholder="The school the student attended before" />
          {err("previousSchool")}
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

type FieldProps = {
  id: string;
  name: string;
  defaultValue: string;
  className: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/** Date of birth with the age worked out as it is typed. */
function DateOfBirth({ field, max, today, error }: { field: FieldProps; max: string; today: string; error: React.ReactNode }) {
  const [dob, setDob] = useState(field.defaultValue);
  const age = ageOn(dob, today);
  return (
    <>
      <div>
        <Label htmlFor="dateOfBirth">Date of birth</Label>
        <input {...field} type="date" required max={max} onChange={(e) => setDob(e.target.value)} />
        {error}
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-slate-800">Age</span>
        <p aria-live="polite" className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 ring-1 ring-slate-200">
          {age === null ? "From the date of birth" : `${age} year${age === 1 ? "" : "s"}`}
        </p>
      </div>
    </>
  );
}

/** Photo picker with a preview. The file is checked again on the server. */
function PhotoField({ hasPhoto, error, invalid }: { hasPhoto: boolean; error: React.ReactNode; invalid: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <div className="sm:col-span-2">
      <Label htmlFor="photo" optional>Student photo</Label>
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
            <img src={preview} alt="Chosen photo" className="h-full w-full object-cover" />
          ) : (
            <Camera aria-hidden className="h-6 w-6 text-slate-400" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <input
            id="photo"
            name="photo"
            type="file"
            accept={PHOTO_ACCEPT}
            aria-invalid={invalid || tooBig || undefined}
            aria-describedby="photo-hint"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setTooBig(!!f && f.size > PHOTO_MAX_BYTES);
              setPreview(f ? URL.createObjectURL(f) : null);
            }}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-sky-800 hover:file:bg-sky-100"
          />
          <p id="photo-hint" className={`mt-1 text-xs ${tooBig ? "text-amber-700" : "text-slate-500"}`}>
            {tooBig ? "This photo is larger than 2 MB. Choose a smaller one." : "JPEG, PNG or WebP, up to 2 MB."}
            {hasPhoto && " Choosing a new photo replaces the current one."}
          </p>
          {hasPhoto && (
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="removePhoto" value="1" className="h-4 w-4 rounded border-slate-300 text-sky-600" />
              Remove the current photo
            </label>
          )}
        </div>
      </div>
      {error}
    </div>
  );
}

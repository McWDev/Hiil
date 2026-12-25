import { inputClass } from "@/src/shared/ui/form";

/** Label + input for the small academic forms (server-rendered inside ActionForm). */
export function Field({
  label,
  name,
  id,
  className = "",
  ...input
}: { label: string; name: string; /** Unique on the page. */ id: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">{label}</label>
      <input id={id} name={name} className={inputClass} {...input} />
    </div>
  );
}

export function Select({
  label,
  name,
  options,
  defaultValue,
  placeholder,
  required,
  id,
  className = "",
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  placeholder?: string;
  required?: boolean;
  /** Unique on the page. */
  id: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue ?? ""} required={required} className={inputClass}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export const fmtDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const fmtRange = (a: string, b: string) => `${fmtDay(a)} – ${fmtDay(b)}`;

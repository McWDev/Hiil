"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, KeyRound, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { logout } from "../actions";

type Props = { fullName: string; username: string; isMainCenter: boolean };

export function UserMenu({ fullName, username, isMainCenter }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const role = isMainCenter ? "Main Center" : "Branch staff";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-3 rounded-xl py-1.5 pr-2 pl-1.5 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-linear-to-br from-sky-100 to-blue-100 text-sm font-semibold text-sky-800">
          {initials}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium text-slate-900">{fullName}</span>
          <span className="block text-xs text-slate-500">{role}</span>
        </span>
        <ChevronDown aria-hidden className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-medium text-slate-900">{fullName}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
              <UserRound aria-hidden className="h-3.5 w-3.5" /> {username}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-sky-700">
              <ShieldCheck aria-hidden className="h-3.5 w-3.5" /> {role}
            </p>
          </div>
          <div className="border-b border-slate-100 p-1.5">
            <Link
              href="/account/password"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <KeyRound aria-hidden className="h-4 w-4 text-slate-500" />
              Change password
            </Link>
          </div>
          <form action={logout} className="p-1.5">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <LogOut aria-hidden className="h-4 w-4 text-slate-500" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

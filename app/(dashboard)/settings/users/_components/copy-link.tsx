"use client";

import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";

/** Shows a one-time sign-in link with a copy button. The link is not stored anywhere in the page afterwards. */
export function CopyLink({ url, expiresAt, purpose }: { url: string; expiresAt: string; purpose: "INVITE" | "RESET" }) {
  const [copied, setCopied] = useState(false);
  const expires = new Date(expiresAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-sky-900">
        <Link2 aria-hidden className="h-4 w-4" />
        {purpose === "INVITE" ? "Invitation link" : "Password reset link"}
      </p>
      <p className="mt-1 text-sm text-sky-800">
        Send this link to the person privately (for example by SMS or WhatsApp). It works once and expires on {expires}.
        You will not see it again; you can always create a new one.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Sign-in link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-sky-200 bg-white px-3 py-2 font-mono text-xs text-slate-800"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800"
        >
          {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

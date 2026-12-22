import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LinkIcon } from "lucide-react";
import { inspectInvitation } from "@/src/modules/identity/users/invitations";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = {
  title: "Set your password · HAMS",
  robots: { index: false, follow: false },
};

/** Public page opened from a one-time invitation or reset link. */
export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-sky-50 to-white px-4 py-12">
      <div className="w-full max-w-sm">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-linear-to-br from-sky-400 to-blue-600 text-lg font-bold text-white shadow-md shadow-sky-500/30">
          H
        </span>
        <Suspense fallback={<div className="mt-8 h-80 animate-pulse rounded-xl bg-sky-50" />}>
          <InviteGate params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function InviteGate({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  const invite = await inspectInvitation(token);

  if (!invite) {
    return (
      <div className="mt-8">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
          <LinkIcon aria-hidden className="h-5 w-5 text-sky-600" /> Link not valid
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This link has expired, was already used, or was replaced by a newer one. Ask your branch or Main Center
          administrator for a new link.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-medium text-sky-800 underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  const firstName = invite.fullName.split(/\s+/)[0];
  return (
    <>
      <h1 className="mt-8 text-2xl font-semibold text-slate-900">
        {invite.purpose === "INVITE" ? `Welcome to HAMS, ${firstName}` : `Set a new password, ${firstName}`}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Choose a password for <span className="font-medium text-slate-900">{invite.username}</span>. You will use it with
        this username to sign in.
      </p>
      <div className="mt-8">
        <AcceptForm token={token} username={invite.username} />
      </div>
    </>
  );
}

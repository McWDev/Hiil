"use client";

import { Printer } from "lucide-react";
import { secondaryButton } from "@/src/shared/ui/form";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={`${secondaryButton} px-3 py-2 print:hidden`}>
      <Printer aria-hidden className="h-4 w-4" /> Print
    </button>
  );
}

"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalRouteError({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error("CivicSnap UI error boundary caught:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F7F6] px-4 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          Workspace Recovery Needed
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {error.message ||
            "An unexpected client error occurred while rendering CivicSnap."}
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#23644B] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1B4F3B]"
        >
          <RotateCcw className="h-4 w-4" />
          Reset Workspace
        </button>
      </div>
    </div>
  );
}

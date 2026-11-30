"use client";

import React, { useEffect } from "react";
import {
  Award,
  CheckCircle2,
  Flame,
  Mail,
  MapPin,
  ShieldCheck,
  Trophy,
  User,
  X,
} from "lucide-react";
import { computeTruthProbability, getRankInfo } from "@/lib/gamification";
import type { CitizenPublicProfile, CivicReport } from "@/lib/schema";
import { getSeverityBadgeClass, getStatusBadgeClass } from "@/lib/uiHelpers";

interface CitizenProfileModalProps {
  profile: CitizenPublicProfile | null;
  reports: CivicReport[];
  onClose: () => void;
}

export function CitizenProfileModal({
  profile,
  reports,
  onClose,
}: CitizenProfileModalProps) {
  useEffect(() => {
    if (!profile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, profile]);

  if (!profile) return null;

  const truthProbability = computeTruthProbability(
    profile.realUploads,
    profile.bluffUploads
  );
  const rankInfo = getRankInfo(profile.xp);
  const citizenReports = reports.filter((r) => r.reporterId === profile.id);

  const truthTone =
    truthProbability >= 80
      ? {
          text: "text-emerald-700",
          bar: "bg-[#23644B]",
          box: "border-emerald-200 bg-emerald-50/70",
        }
      : truthProbability >= 50
        ? {
            text: "text-amber-700",
            bar: "bg-amber-500",
            box: "border-amber-200 bg-amber-50/70",
          }
        : {
            text: "text-rose-700",
            bar: "bg-rose-600",
            box: "border-rose-200 bg-rose-50/70",
          };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="citizen-profile-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_70px_rgba(15,23,42,0.2)] sm:p-7"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-blue-200 bg-blue-50 text-blue-700">
              <User className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="citizen-profile-modal-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {profile.name}
                </h2>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  {rankInfo.currentRank}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Mail className="h-3.5 w-3.5" />
                {profile.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close citizen profile"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Large Truth Probability Meter */}
        <div className={`mt-5 rounded-2xl border p-4 sm:p-5 ${truthTone.box}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                TRUTH PROBABILITY METER
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                {profile.realUploads} Real Issues / {profile.bluffUploads} Bluff
                Attempts
              </p>
            </div>
            <span className={`font-mono text-3xl font-extrabold ${truthTone.text}`}>
              {truthProbability}%
            </span>
          </div>

          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-slate-200/80">
            <div
              className={`h-full rounded-full transition-all ${truthTone.bar}`}
              style={{ width: `${truthProbability}%` }}
            />
          </div>
        </div>

        {/* Trust, XP & Streak Stats */}
        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-[#23644B]" />
              Trust
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900">
              {profile.trustScore}%
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <Trophy className="h-3.5 w-3.5 text-blue-600" />
              XP
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900">
              {profile.xp}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              Streak
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900">
              {profile.streakDays}d
            </p>
          </div>
        </div>

        {/* Earned Badges */}
        <div className="mt-5">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <Award className="h-3.5 w-3.5 text-[#23644B]" />
            VERIFIED BADGES ({profile.unlockedBadges.length})
          </p>
          {profile.unlockedBadges.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {profile.unlockedBadges.map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {badge}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No badges earned yet.</p>
          )}
        </div>

        {/* Past Submitted Reports */}
        <div className="mt-5">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            SUBMITTED REPORTS ({citizenReports.length})
          </p>
          {citizenReports.length > 0 ? (
            <div className="space-y-2.5">
              {citizenReports.map((report) => (
                <div
                  key={report.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={report.resolutionProofImage || report.imagePreview}
                    alt={report.analysis.issueTitle}
                    className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {report.analysis.issueTitle}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {report.locationLabel}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getSeverityBadgeClass(
                          report.analysis.severity
                        )}`}
                      >
                        {report.analysis.severity}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(
                          report.status
                        )}`}
                      >
                        {report.status}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
              No reports submitted by this citizen in the current ledger.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

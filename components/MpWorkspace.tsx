"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  BadgeDollarSign,
  CheckCircle2,
  Clock,
  Landmark,
  MapPin,
  Send,
  ShieldAlert,
  User,
  Users,
} from "lucide-react";
import { CitizenProfileModal } from "@/components/CitizenProfileModal";
import { computeTruthProbability, getRankInfo } from "@/lib/gamification";
import {
  formatDomainLabel,
  SCENARIO_DOMAINS,
  type CitizenPublicProfile,
  type CivicReport,
  type ScenarioDomain,
  type UserProfile,
} from "@/lib/schema";
import {
  getSeverityBadgeClass,
  getStatusBadgeClass,
  getTruthBadgeClass,
  resolveCitizenProfileForReport,
} from "@/lib/uiHelpers";

const QUICK_DIRECTIVES = [
  "Prioritize within 12 hours — public safety critical",
  "Deploy emergency barricades & submit repair audit by EOD",
  "Coordinate Tier-2 statutory engineering inspection immediately",
] as const;

interface MpWorkspaceProps {
  user: UserProfile;
  reports: CivicReport[];
  citizenProfiles: CitizenPublicProfile[];
  onUpdateReports: (nextReports: CivicReport[]) => void;
}

export function MpWorkspace({
  user,
  reports,
  citizenProfiles,
  onUpdateReports,
}: MpWorkspaceProps) {
  const [filterMode, setFilterMode] = useState<"escalated" | "all" | "citizens">(
    "escalated"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectingProfile, setInspectingProfile] =
    useState<CitizenPublicProfile | null>(null);

  const sortedCitizenProfiles = useMemo(() => {
    return [...citizenProfiles].sort((a, b) => {
      const tpA = computeTruthProbability(a.realUploads, a.bluffUploads);
      const tpB = computeTruthProbability(b.realUploads, b.bluffUploads);
      if (tpB !== tpA) return tpB - tpA;
      return b.xp - a.xp;
    });
  }, [citizenProfiles]);
  const [budgetInputs, setBudgetInputs] = useState<Record<string, string>>({});
  const [directiveInputs, setDirectiveInputs] = useState<
    Record<string, string>
  >({});
  const [mpToast, setMpToast] = useState<string | null>(null);

  const nonQuarantined = useMemo(
    () => reports.filter((r) => r.status !== "Quarantined"),
    [reports]
  );

  const activeIssuesCount = nonQuarantined.filter(
    (r) => r.status !== "Resolved"
  ).length;
  const slaBreachesCount = nonQuarantined.filter(
    (r) =>
      r.status !== "Resolved" &&
      (r.slaBreached || r.status === "Escalated" || r.currentTier >= 2)
  ).length;
  const citizensImpacted = nonQuarantined.reduce(
    (sum, r) => sum + r.corroborationCount,
    0
  );
  const sanctionedBudget = nonQuarantined.reduce(
    (sum, r) =>
      sum +
      (r.budgetApproved
        ? (r.approvedBudgetUsd ?? r.analysis.estimatedBudgetUsd)
        : 0),
    0
  );

  const domainStats = useMemo(() => {
    const counts = new Map<ScenarioDomain, number>();
    for (const r of nonQuarantined) {
      counts.set(
        r.analysis.scenarioDomain,
        (counts.get(r.analysis.scenarioDomain) ?? 0) + 1
      );
    }
    const maxCount = Math.max(1, ...Array.from(counts.values()));
    return SCENARIO_DOMAINS.map((domain) => ({
      domain,
      label: formatDomainLabel(domain),
      count: counts.get(domain) ?? 0,
      pct: Math.round(((counts.get(domain) ?? 0) / maxCount) * 100),
    })).filter((item) => item.count > 0);
  }, [nonQuarantined]);

  const filteredHotspots = useMemo(() => {
    return nonQuarantined
      .filter((r) => {
        if (filterMode === "all") return true;
        return (
          r.slaBreached ||
          r.status === "Escalated" ||
          r.currentTier >= 2 ||
          r.analysis.severity === "Critical" ||
          r.corroborationCount >= 2
        );
      })
      .sort((a, b) => {
        const aWeight =
          (a.slaBreached ? 50 : 0) +
          (a.analysis.severity === "Critical" ? 30 : 0) +
          a.corroborationCount * 3;
        const bWeight =
          (b.slaBreached ? 50 : 0) +
          (b.analysis.severity === "Critical" ? 30 : 0) +
          b.corroborationCount * 3;
        return bWeight - aWeight;
      });
  }, [filterMode, nonQuarantined]);

  const activeHotspot =
    filteredHotspots.find((r) => r.id === selectedId) ??
    filteredHotspots[0] ??
    null;

  const notify = (msg: string) => {
    setMpToast(msg);
    setTimeout(() => {
      setMpToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  const handleApproveBudget = (ticket: CivicReport) => {
    const raw =
      budgetInputs[ticket.id] ?? String(ticket.analysis.estimatedBudgetUsd);
    const parsed = Number.parseInt(raw, 10);
    const approvedAmount =
      Number.isFinite(parsed) && parsed > 0
        ? parsed
        : ticket.analysis.estimatedBudgetUsd;

    const next = reports.map((r) =>
      r.id === ticket.id
        ? {
            ...r,
            budgetApproved: true,
            approvedBudgetUsd: approvedAmount,
          }
        : r
    );
    onUpdateReports(next);
    notify(
      `Approved $${approvedAmount.toLocaleString()} emergency fund for "${ticket.analysis.issueTitle}"`
    );
  };

  const handleIssueDirective = (ticket: CivicReport) => {
    const text = (directiveInputs[ticket.id] ?? ticket.mpDirective ?? "").trim();
    if (!text) return;

    const nextStatus =
      ticket.status === "Resolved"
        ? "Resolved"
        : ticket.status === "In Progress"
          ? "In Progress"
          : "Escalated";

    const next = reports.map((r) =>
      r.id === ticket.id
        ? {
            ...r,
            currentTier: 3 as const,
            status: nextStatus as CivicReport["status"],
            mpDirective: `${text} — ${user.name}`,
          }
        : r
    );
    onUpdateReports(next);
    notify("Executive Directive pushed live to Civil Authority queue");
  };

  return (
    <div className="space-y-6">
      {/* Executive KPI Strip (4 cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[
          {
            label: "CONSTITUENCY ACTIVE ISSUES",
            value: activeIssuesCount,
            sub: `${nonQuarantined.length} verified records`,
            tone: "text-slate-900",
          },
          {
            label: "SLA BREACHES / ESCALATED",
            value: slaBreachesCount,
            sub: "Requiring Tier-3 oversight",
            tone: "text-rose-600",
          },
          {
            label: "TOTAL CITIZENS IMPACTED",
            value: citizensImpacted,
            sub: "Corroborated reports",
            tone: "text-blue-600",
          },
          {
            label: "SANCTIONED RELIEF BUDGET",
            value: `$${sanctionedBudget.toLocaleString()}`,
            sub: "Approved MPLADS / relief",
            tone: "text-[#23644B]",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.05)]"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {kpi.label}
            </p>
            <p className={`mt-1 text-2xl font-bold ${kpi.tone}`}>{kpi.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Domain & Severity Analytics Bar */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[#23644B]" />
            <h2 className="text-sm font-bold text-slate-900">
              Constituency Scenario Distribution
            </h2>
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            ALL ACTIVE DOMAINS
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {domainStats.map((item) => (
            <div
              key={item.domain}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>{item.label}</span>
                <span className="font-mono text-[#23644B]">{item.count}</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[#23644B] transition-all"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {mpToast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {mpToast}
        </div>
      )}

      {/* View Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <h2 className="px-1 text-sm font-bold text-slate-900">
          {filterMode === "citizens"
            ? "Constituent Citizen Profiles (Sorted by Truth Probability)"
            : "Escalated Hotspots & SLA Breaches"}
        </h2>
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setFilterMode("escalated")}
            className={`min-h-11 rounded-lg px-3 text-xs font-bold transition ${
              filterMode === "escalated"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Escalated &amp; Critical
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`min-h-11 rounded-lg px-3 text-xs font-bold transition ${
              filterMode === "all"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            All Constituency Reports
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("citizens")}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
              filterMode === "citizens"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Users className="h-3.5 w-3.5 text-[#23644B]" />
            Citizen Profiles ({sortedCitizenProfiles.length})
          </button>
        </div>
      </div>

      {filterMode === "citizens" ? (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sortedCitizenProfiles.map((profile) => {
            const truthPct = computeTruthProbability(
              profile.realUploads,
              profile.bluffUploads
            );
            const rankInfo = getRankInfo(profile.xp);
            const submittedCount = reports.filter(
              (r) => r.reporterId === profile.id
            ).length;

            return (
              <div
                key={profile.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-slate-900">
                        {profile.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {profile.email}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold ${getTruthBadgeClass(
                        truthPct
                      )}`}
                    >
                      {truthPct}% Truth
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                      {rankInfo.currentRank}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {profile.xp} XP · {profile.trustScore}% Trust
                    </span>
                  </div>

                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">
                      {profile.realUploads} Real Issues / {profile.bluffUploads}{" "}
                      Bluff Attempts
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {submittedCount} ledger filings ·{" "}
                      {profile.unlockedBadges.length} badges
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectingProfile(profile)}
                  className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#23644B] px-4 text-xs font-bold text-white transition hover:bg-[#1B4F3B]"
                >
                  <User className="h-3.5 w-3.5" />
                  View Citizen Profile
                </button>
              </div>
            );
          })}
        </section>
      ) : (
        /* Escalated Hotspots & Executive Action Panel */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Command Table / List (6 cols) */}
          <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.05)] sm:p-5 lg:col-span-6">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                HOTSPOT QUEUE ({filteredHotspots.length})
              </span>
            </div>

            <div className="space-y-2.5">
              {filteredHotspots.map((hotspot) => {
                const selected = activeHotspot?.id === hotspot.id;
                const reporterProfile = resolveCitizenProfileForReport(
                  hotspot,
                  citizenProfiles
                );
                const truthPct = computeTruthProbability(
                  reporterProfile.realUploads,
                  reporterProfile.bluffUploads
                );

                return (
                  <div
                    key={hotspot.id}
                    className={`rounded-xl border p-3.5 transition ${
                      selected
                        ? "border-rose-300 bg-rose-50/40 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(hotspot.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-1 text-sm font-bold text-slate-900">
                          {hotspot.analysis.issueTitle}
                        </p>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${getSeverityBadgeClass(
                            hotspot.analysis.severity
                          )}`}
                        >
                          {hotspot.analysis.severity}
                        </span>
                      </div>

                      <p className="mt-1 truncate text-xs text-slate-500">
                        {hotspot.locationLabel}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(
                            hotspot.status
                          )}`}
                        >
                          {hotspot.status}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                          <Users className="h-2.5 w-2.5" />
                          {hotspot.corroborationCount} Citizens
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          Est. $
                          {hotspot.analysis.estimatedBudgetUsd.toLocaleString()}
                        </span>
                        {hotspot.slaBreached && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            SLA BREACH
                          </span>
                        )}
                        {hotspot.budgetApproved && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            FUNDED
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-slate-700">
                          {reporterProfile.name}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${getTruthBadgeClass(
                            truthPct
                          )}`}
                        >
                          {truthPct}% Truth
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectingProfile(reporterProfile)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold text-blue-700 transition hover:bg-blue-50"
                      >
                        <User className="h-3 w-3" />
                        View Citizen Profile
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Executive Action Drawer/Panel (6 cols) */}
          <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)] lg:col-span-6">
            {activeHotspot ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                        MP OVERSIGHT · TIER {activeHotspot.currentTier}
                      </span>
                      {activeHotspot.slaBreached && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                          <AlertOctagon className="h-3 w-3" />
                          SLA BREACHED
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-slate-900">
                      {activeHotspot.analysis.issueTitle}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-rose-600" />
                      {activeHotspot.locationLabel}
                    </p>
                    {(() => {
                      const reporterProfile = resolveCitizenProfileForReport(
                        activeHotspot,
                        citizenProfiles
                      );
                      const truthPct = computeTruthProbability(
                        reporterProfile.realUploads,
                        reporterProfile.bluffUploads
                      );
                      return (
                        <button
                          type="button"
                          onClick={() => setInspectingProfile(reporterProfile)}
                          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1 text-xs font-bold text-blue-800 transition hover:bg-blue-100"
                        >
                          <User className="h-3.5 w-3.5 text-blue-600" />
                          <span>{reporterProfile.name}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${getTruthBadgeClass(
                              truthPct
                            )}`}
                          >
                            {truthPct}% Truth
                          </span>
                          <span className="text-[11px] underline">
                            View Citizen Profile
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      activeHotspot.resolutionProofImage ||
                      activeHotspot.imagePreview
                    }
                    alt={activeHotspot.analysis.issueTitle}
                    className="h-40 w-full object-cover"
                  />
                </div>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                  <p className="font-bold uppercase tracking-wider text-slate-500">
                    TIER-1 RESPONSIBLE AUTHORITY
                  </p>
                  <p className="font-semibold text-slate-900">
                    {activeHotspot.analysis.tier1Authority}
                  </p>
                  <p className="leading-relaxed text-slate-600">
                    {activeHotspot.analysis.visualEvidence}
                  </p>
                  <p className="flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    SLA: {activeHotspot.analysis.tier1SlaHours}h · AI Est: $
                    {activeHotspot.analysis.estimatedBudgetUsd.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Budget Sanction Action */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#23644B]">
                    <BadgeDollarSign className="h-4 w-4" />
                    EMERGENCY FUND SANCTION (USD)
                  </span>
                  {activeHotspot.budgetApproved && (
                    <span className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-700">
                      Approved: $
                      {(
                        activeHotspot.approvedBudgetUsd ??
                        activeHotspot.analysis.estimatedBudgetUsd
                      ).toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="number"
                    min={0}
                    value={
                      budgetInputs[activeHotspot.id] ??
                      String(
                        activeHotspot.approvedBudgetUsd ??
                          activeHotspot.analysis.estimatedBudgetUsd
                      )
                    }
                    onChange={(e) =>
                      setBudgetInputs((prev) => ({
                        ...prev,
                        [activeHotspot.id]: e.target.value,
                      }))
                    }
                    aria-label="Sanction amount in USD"
                    className="min-h-11 w-full rounded-xl border border-emerald-200 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 outline-none focus:border-[#23644B]"
                  />
                  <button
                    type="button"
                    onClick={() => handleApproveBudget(activeHotspot)}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#23644B] px-4 text-xs font-bold text-white hover:bg-[#1B4F3B]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Emergency Fund
                  </button>
                </div>
              </div>

              {/* Direct Authority Directive */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                <label
                  htmlFor="mp-directive-input"
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-700"
                >
                  <ShieldAlert className="h-4 w-4" />
                  ISSUE DIRECT AUTHORITY DIRECTIVE
                </label>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_DIRECTIVES.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setDirectiveInputs((prev) => ({
                          ...prev,
                          [activeHotspot.id]: preset,
                        }))
                      }
                      className="min-h-11 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="mp-directive-input"
                    type="text"
                    value={
                      directiveInputs[activeHotspot.id] ??
                      activeHotspot.mpDirective ??
                      ""
                    }
                    onChange={(e) =>
                      setDirectiveInputs((prev) => ({
                        ...prev,
                        [activeHotspot.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter binding executive directive..."
                    className="min-h-11 w-full rounded-xl border border-rose-200 bg-white px-3.5 text-sm text-slate-900 outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleIssueDirective(activeHotspot)}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Send className="h-4 w-4" />
                    Issue Executive Directive
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[340px] flex-col items-center justify-center text-center text-slate-500">
              <Landmark className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                Select a hotspot for MP oversight
              </p>
              <p className="mt-1 text-xs">
                Sanction emergency repair funds or issue directives to field
                authorities.
              </p>
            </div>
          )}
          </section>
        </div>
      )}

      <CitizenProfileModal
        profile={inspectingProfile}
        reports={reports}
        onClose={() => setInspectingProfile(null)}
      />
    </div>
  );
}

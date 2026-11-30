"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Building2,
  Camera,
  Clock,
  Code2,
  FileWarning,
  Hammer,
  MapPin,
  ShieldCheck,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { CitizenProfileModal } from "@/components/CitizenProfileModal";
import { computeTruthProbability } from "@/lib/gamification";
import { buildOpen311Payload } from "@/lib/geo";
import { compressAndHashImage } from "@/lib/imageUtils";
import {
  formatDomainLabel,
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

type DomainFilter =
  | "ALL"
  | "MUNICIPAL_CIVIC"
  | "EDUCATIONAL_INSTITUTION"
  | "HEALTHCARE_FACILITY"
  | "TRANSIT_RAIL_AIRPORT"
  | "POWER_WATER_TELECOM_UTILITY"
  | "PRIVATE_RESIDENTIAL_COMMERCIAL";

const DOMAIN_FILTERS: readonly { id: DomainFilter; label: string }[] = [
  { id: "ALL", label: "All Domains" },
  { id: "MUNICIPAL_CIVIC", label: "Municipal" },
  { id: "EDUCATIONAL_INSTITUTION", label: "Educational" },
  { id: "HEALTHCARE_FACILITY", label: "Healthcare" },
  { id: "TRANSIT_RAIL_AIRPORT", label: "Transit/Rail" },
  { id: "POWER_WATER_TELECOM_UTILITY", label: "Utility" },
  { id: "PRIVATE_RESIDENTIAL_COMMERCIAL", label: "Residential/Commercial" },
];

interface AuthorityWorkspaceProps {
  user: UserProfile;
  reports: CivicReport[];
  citizenProfiles: CitizenPublicProfile[];
  onUpdateReports: (nextReports: CivicReport[]) => void;
}

export function AuthorityWorkspace({
  user,
  reports,
  citizenProfiles,
  onUpdateReports,
}: AuthorityWorkspaceProps) {
  const resolutionFileRef = useRef<HTMLInputElement | null>(null);

  const [domainFilter, setDomainFilter] = useState<DomainFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectingProfile, setInspectingProfile] =
    useState<CitizenPublicProfile | null>(null);
  const [crewDraft, setCrewDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [showOpen311, setShowOpen311] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const actionableReports = useMemo(() => {
    return reports
      .filter((r) => r.status !== "Quarantined")
      .filter((r) =>
        domainFilter === "ALL"
          ? true
          : r.analysis.scenarioDomain === (domainFilter as ScenarioDomain)
      )
      .sort((a, b) => {
        // Pin MP Directives & SLA Breaches first
        const aScore =
          (a.mpDirective ? 100 : 0) +
          (a.slaBreached ? 50 : 0) +
          (a.analysis.severity === "Critical" ? 25 : 0) +
          (a.status === "Resolved" ? -100 : 0);
        const bScore =
          (b.mpDirective ? 100 : 0) +
          (b.slaBreached ? 50 : 0) +
          (b.analysis.severity === "Critical" ? 25 : 0) +
          (b.status === "Resolved" ? -100 : 0);
        return bScore - aScore;
      });
  }, [domainFilter, reports]);

  const activeTicket =
    actionableReports.find((r) => r.id === selectedId) ??
    actionableReports[0] ??
    null;

  const nonQuarantined = reports.filter((r) => r.status !== "Quarantined");
  const openQueueCount = nonQuarantined.filter(
    (r) => r.status !== "Resolved"
  ).length;
  const criticalEscalatedCount = nonQuarantined.filter(
    (r) =>
      r.status !== "Resolved" &&
      (r.analysis.severity === "Critical" ||
        r.status === "Escalated" ||
        r.slaBreached)
  ).length;
  const mpDirectivesCount = nonQuarantined.filter(
    (r) => Boolean(r.mpDirective) && r.status !== "Resolved"
  ).length;
  const resolvedRate =
    nonQuarantined.length > 0
      ? Math.round(
        (nonQuarantined.filter((r) => r.status === "Resolved").length /
          nonQuarantined.length) *
        100
      )
      : 0;

  const updateTicket = (
    ticketId: string,
    patch: Partial<CivicReport>,
    feedbackMsg: string
  ) => {
    const next = reports.map((r) =>
      r.id === ticketId ? { ...r, ...patch } : r
    );
    onUpdateReports(next);
    setStatusFeedback(feedbackMsg);
    setTimeout(() => {
      setStatusFeedback((cur) => (cur === feedbackMsg ? null : cur));
    }, 3000);
  };

  const handleResolutionUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !activeTicket) return;

    try {
      const compressed = await compressAndHashImage(file);
      const currentCrew =
        crewDraft[activeTicket.id] ?? activeTicket.assignedTeam ?? "";
      const currentNote =
        noteDraft[activeTicket.id] ?? activeTicket.authorityNote ?? "";

      updateTicket(
        activeTicket.id,
        {
          status: "Resolved",
          slaBreached: false,
          resolutionProofImage: compressed.dataUrl,
          assignedTeam: currentCrew.trim() || activeTicket.assignedTeam,
          authorityNote:
            currentNote.trim() ||
            `Field resolution verified and closed by ${user.name}.`,
        },
        "Resolution photo uploaded — ticket marked Resolved"
      );
    } catch {
      setStatusFeedback("Failed to process resolution proof image.");
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={resolutionFileRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleResolutionUpload}
        className="sr-only"
      />

      {/* KPI Strip (4 cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[
          {
            label: "ASSIGNED QUEUE",
            value: openQueueCount,
            sub: "Open across domains",
            tone: "text-slate-900",
          },
          {
            label: "CRITICAL / ESCALATED",
            value: criticalEscalatedCount,
            sub: "SLA risk or escalated",
            tone: "text-rose-600",
          },
          {
            label: "PENDING MP DIRECTIVES",
            value: mpDirectivesCount,
            sub: "Executive priority",
            tone: "text-amber-600",
          },
          {
            label: "RESOLVED RATE",
            value: `${resolvedRate}%`,
            sub: `${nonQuarantined.length} total verified`,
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

      {/* Domain Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          AUTHORITY DOMAIN:
        </span>
        {DOMAIN_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setDomainFilter(f.id)}
            className={`min-h-11 rounded-xl px-3.5 text-xs font-bold transition ${domainFilter === f.id
              ? "bg-[#23644B] text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {statusFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800"
        >
          {statusFeedback}
        </div>
      )}

      {/* Master-Detail Split View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Pane: Queue List (5 cols) */}
        <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.05)] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">
              Departmental Triage Queue
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-600">
              {actionableReports.length}
            </span>
          </div>

          {actionableReports.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              No tickets match the selected domain filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {actionableReports.map((ticket) => {
                const selected = activeTicket?.id === ticket.id;
                const reporterProfile = resolveCitizenProfileForReport(
                  ticket,
                  citizenProfiles
                );
                const truthPct = computeTruthProbability(
                  reporterProfile.realUploads,
                  reporterProfile.bluffUploads
                );

                return (
                  <div
                    key={ticket.id}
                    className={`rounded-xl border p-3.5 transition ${selected
                      ? "border-[#23644B] bg-emerald-50/50 shadow-sm"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(ticket.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-1 text-sm font-bold text-slate-900">
                          {ticket.analysis.issueTitle}
                        </p>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${getSeverityBadgeClass(
                            ticket.analysis.severity
                          )}`}
                        >
                          {ticket.analysis.severity}
                        </span>
                      </div>

                      <p className="mt-1 truncate text-xs text-slate-500">
                        {ticket.locationLabel}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {formatDomainLabel(ticket.analysis.scenarioDomain)}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(
                            ticket.status
                          )}`}
                        >
                          {ticket.status}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                          <Users className="h-2.5 w-2.5" />
                          {ticket.corroborationCount} Citizens
                        </span>
                        {ticket.slaBreached && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            SLA BREACHED
                          </span>
                        )}
                        {ticket.mpDirective && (
                          <span className="rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            MP DIRECTIVE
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
          )}
        </section>

        {/* Right Pane: Action & Dispatch Inspector (7 cols) */}
        <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)] lg:col-span-7">
          {activeTicket ? (
            <div className="space-y-4">
              {/* MP Directive Banner */}
              {activeTicket.mpDirective && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-700">
                      <FileWarning className="h-4 w-4" />
                      MP EXECUTIVE DIRECTIVE
                    </span>
                    {activeTicket.budgetApproved && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-700">
                        Approved Fund: $
                        {(
                          activeTicket.approvedBudgetUsd ??
                          activeTicket.analysis.estimatedBudgetUsd
                        ).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-rose-950">
                    {activeTicket.mpDirective}
                  </p>
                </div>
              )}

              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getSeverityBadgeClass(
                        activeTicket.analysis.severity
                      )}`}
                    >
                      {activeTicket.analysis.severity}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getStatusBadgeClass(
                        activeTicket.status
                      )}`}
                    >
                      {activeTicket.status}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                      Tier {activeTicket.currentTier} ·{" "}
                      {activeTicket.open311ServiceCode}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900">
                    {activeTicket.analysis.issueTitle}
                  </h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-[#23644B]" />
                    {activeTicket.locationLabel}
                  </p>
                  {(() => {
                    const reporterProfile = resolveCitizenProfileForReport(
                      activeTicket,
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
                  {(() => {
                    const reporterProfile = resolveCitizenProfileForReport(
                      activeTicket,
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

                <button
                  type="button"
                  onClick={() => setShowOpen311((prev) => !prev)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Code2 className="h-4 w-4 text-[#23644B]" />
                  {showOpen311 ? "Hide Open311" : "Open311 v2 JSON"}
                </button>
              </div>

              {/* Photo + Visual Audit */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      activeTicket.resolutionProofImage ||
                      activeTicket.imagePreview
                    }
                    alt={activeTicket.analysis.issueTitle}
                    className="h-44 w-full object-cover"
                  />
                </div>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                  <p className="font-bold uppercase tracking-wider text-slate-500">
                    AI VISUAL AUDIT
                  </p>
                  <p className="leading-relaxed text-slate-700">
                    {activeTicket.analysis.visualEvidence}
                  </p>
                  <div className="pt-1 text-[11px] text-slate-500">
                    <span className="font-bold text-slate-700">
                      Primary Authority:
                    </span>{" "}
                    {activeTicket.analysis.tier1Authority}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    SLA Window: {activeTicket.analysis.tier1SlaHours}h
                  </div>
                </div>
              </div>

              {/* 3-Tier Chain */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  ROUTING CHAIN
                </p>
                <div className="space-y-1 text-slate-700">
                  <p>
                    <strong>Tier 1:</strong>{" "}
                    {activeTicket.analysis.tier1Authority}
                  </p>
                  <p>
                    <strong>Tier 2:</strong>{" "}
                    {activeTicket.analysis.tier2Authority}
                  </p>
                  <p>
                    <strong>Tier 3:</strong>{" "}
                    {activeTicket.analysis.tier3Oversight}
                  </p>
                </div>
              </div>

              {showOpen311 && (
                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 font-mono text-xs text-emerald-300">
                  {JSON.stringify(buildOpen311Payload(activeTicket), null, 2)}
                </pre>
              )}

              {/* Operational Controls */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="authority-crew-input"
                      className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                    >
                      ASSIGN FIELD CREW
                    </label>
                    <input
                      id="authority-crew-input"
                      type="text"
                      value={
                        crewDraft[activeTicket.id] ??
                        activeTicket.assignedTeam ??
                        ""
                      }
                      onChange={(e) =>
                        setCrewDraft((prev) => ({
                          ...prev,
                          [activeTicket.id]: e.target.value,
                        }))
                      }
                      placeholder="e.g. Rapid Drainage Unit B"
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#23644B]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="authority-note-input"
                      className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                    >
                      AUTHORITY STATUS NOTE
                    </label>
                    <input
                      id="authority-note-input"
                      type="text"
                      value={
                        noteDraft[activeTicket.id] ??
                        activeTicket.authorityNote ??
                        ""
                      }
                      onChange={(e) =>
                        setNoteDraft((prev) => ({
                          ...prev,
                          [activeTicket.id]: e.target.value,
                        }))
                      }
                      placeholder="Crew dispatched / materials ordered"
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#23644B]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateTicket(
                        activeTicket.id,
                        {
                          status: "Acknowledged",
                          assignedTeam:
                            (
                              crewDraft[activeTicket.id] ??
                              activeTicket.assignedTeam ??
                              ""
                            ).trim() || undefined,
                          authorityNote:
                            (
                              noteDraft[activeTicket.id] ??
                              activeTicket.authorityNote ??
                              ""
                            ).trim() || "Acknowledged by operations desk.",
                        },
                        "Ticket acknowledged & saved to shared ledger"
                      )
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Acknowledge
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateTicket(
                        activeTicket.id,
                        {
                          status: "In Progress",
                          assignedTeam:
                            (
                              crewDraft[activeTicket.id] ??
                              activeTicket.assignedTeam ??
                              ""
                            ).trim() || "Assigned Field Unit",
                          authorityNote:
                            (
                              noteDraft[activeTicket.id] ??
                              activeTicket.authorityNote ??
                              ""
                            ).trim() || "Field crew actively executing repairs.",
                        },
                        "Ticket marked In Progress"
                      )
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                  >
                    <Wrench className="h-4 w-4" />
                    Mark In Progress
                  </button>

                  <button
                    type="button"
                    onClick={() => resolutionFileRef.current?.click()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#23644B] px-4 text-xs font-bold text-white hover:bg-[#1B4F3B]"
                  >
                    <Camera className="h-4 w-4" />
                    Upload Resolution Photo &amp; Close
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateTicket(
                        activeTicket.id,
                        {
                          assignedTeam:
                            (
                              crewDraft[activeTicket.id] ??
                              activeTicket.assignedTeam ??
                              ""
                            ).trim() || undefined,
                          authorityNote:
                            (
                              noteDraft[activeTicket.id] ??
                              activeTicket.authorityNote ??
                              ""
                            ).trim() || undefined,
                        },
                        "Crew & authority note saved"
                      )
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Hammer className="h-4 w-4" />
                    Save Note
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[360px] flex-col items-center justify-center text-center text-slate-500">
              <Building2 className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                Select a ticket from the queue
              </p>
              <p className="mt-1 text-xs">
                Inspect AI evidence, assign crews, or close resolved hazards.
              </p>
            </div>
          )}
        </section>
      </div>

      <CitizenProfileModal
        profile={inspectingProfile}
        reports={reports}
        onClose={() => setInspectingProfile(null)}
      />
    </div>
  );
}

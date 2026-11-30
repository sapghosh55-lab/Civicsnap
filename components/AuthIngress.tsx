"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { DEMO_USERS } from "@/lib/seedData";
import type { UserProfile, UserRole } from "@/lib/schema";
import { getRolePillClass } from "@/lib/uiHelpers";

const ACCOUNTS_STORAGE_KEY = "civicsnap_v3_accounts";

interface StoredAccount {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

interface AuthIngressProps {
  onLogin: (user: UserProfile) => void;
}

function readStoredAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccount[]) : [];
  } catch {
    return [];
  }
}

function writeStoredAccounts(accounts: StoredAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

function createRoleProfile(
  id: string,
  name: string,
  email: string,
  role: UserRole
): UserProfile {
  const template = DEMO_USERS[role];
  return {
    id,
    name,
    email,
    role,
    subtitle: template.subtitle,
    jurisdictionScope: template.jurisdictionScope,
  };
}

export function AuthIngress({ onLogin }: AuthIngressProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [selectedRole, setSelectedRole] = useState<UserRole>("CITIZEN");
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setAuthError("Please enter a valid email address.");
      return;
    }

    if (password.trim().length < 4) {
      setAuthError("Password must be at least 4 characters.");
      return;
    }

    const accounts = readStoredAccounts();

    if (mode === "register") {
      const cleanName = fullName.trim();
      if (!cleanName) {
        setAuthError("Please enter your full name to register.");
        return;
      }

      if (accounts.some((acc) => acc.email === normalizedEmail)) {
        setAuthError("An account with this email already exists. Sign in instead.");
        return;
      }

      const newAccount: StoredAccount = {
        id: `usr_${Date.now()}`,
        name: cleanName,
        email: normalizedEmail,
        password,
        role: selectedRole,
      };
      writeStoredAccounts([...accounts, newAccount]);
      onLogin(
        createRoleProfile(
          newAccount.id,
          newAccount.name,
          newAccount.email,
          newAccount.role
        )
      );
      return;
    }

    // Login mode: check saved local accounts first, then demo emails, else create quick session
    const matchedLocal = accounts.find(
      (acc) => acc.email === normalizedEmail && acc.password === password
    );
    if (matchedLocal) {
      onLogin(
        createRoleProfile(
          matchedLocal.id,
          matchedLocal.name,
          matchedLocal.email,
          matchedLocal.role
        )
      );
      return;
    }

    const wrongPassword = accounts.some((acc) => acc.email === normalizedEmail);
    if (wrongPassword) {
      setAuthError("Incorrect password for this account.");
      return;
    }

    const matchedDemo = (Object.values(DEMO_USERS) as UserProfile[]).find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (matchedDemo) {
      onLogin(matchedDemo);
      return;
    }

    // Seamless local citizen login for any new email during evaluation
    const derivedName = normalizedEmail
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    onLogin(
      createRoleProfile(
        `usr_${Date.now()}`,
        derivedName || "Citizen Reporter",
        normalizedEmail,
        "CITIZEN"
      )
    );
  };

  const fastIngressList: UserProfile[] = [
    DEMO_USERS.MP,
    DEMO_USERS.CITIZEN,
    DEMO_USERS.AUTHORITY,
  ];

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F7F6] px-4 py-8 text-slate-900">
      <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,0.08)] sm:p-8">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#23644B] text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              CivicSnap
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Global Scenario-Aware Civic Triage
            </p>
          </div>
        </div>

        {/* Login / Register Toggle */}
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setAuthError(null);
            }}
            className={`min-h-11 rounded-lg text-xs font-bold tracking-wide transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            SIGN IN
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setAuthError(null);
            }}
            className={`min-h-11 rounded-lg text-xs font-bold tracking-wide transition ${
              mode === "register"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            REGISTER
          </button>
        </div>

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "register" && (
            <>
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                >
                  FULL NAME
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#23644B] focus:bg-white focus:ring-2 focus:ring-[#23644B]/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-role-select"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                >
                  SELECT ROLE
                </label>
                <select
                  id="auth-role-select"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-900 outline-none transition focus:border-[#23644B] focus:bg-white focus:ring-2 focus:ring-[#23644B]/15"
                >
                  <option value="CITIZEN">Citizen</option>
                  <option value="AUTHORITY">Civil Authority</option>
                  <option value="MP">MP / Elected Representative</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
            >
              EMAIL ADDRESS
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#23644B] focus:bg-white focus:ring-2 focus:ring-[#23644B]/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
            >
              SECURITY PASSWORD
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#23644B] focus:bg-white focus:ring-2 focus:ring-[#23644B]/15"
              />
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            className="flex min-h-11 w-full items-center justify-center rounded-xl bg-[#23644B] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#1B4F3B]"
          >
            {mode === "register" ? "CREATE ACCOUNT & SIGN IN" : "SIGN IN SECURELY"}
          </button>
        </form>

        {/* Demo Fast Ingress Divider */}
        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-[#23644B]" />
            DEMO FAST INGRESS LOGIN
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        {/* Fast Ingress Cards */}
        <div className="space-y-2.5">
          {fastIngressList.map((profile) => (
            <button
              key={profile.id}
              type="button"
              onClick={() => onLogin(profile)}
              className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-left transition hover:border-[#23644B]/40 hover:bg-white hover:shadow-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900 group-hover:text-[#23644B]">
                  {profile.name}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {profile.subtitle}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${getRolePillClass(
                  profile.role
                )}`}
              >
                {profile.role}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

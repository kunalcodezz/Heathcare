import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileCheck2,
  FileText,
  GitCompare,
  Plus,
  Upload,
  Users,
} from 'lucide-react';
import type { AuditEvent, DashboardStats, PatientListItem } from '../types/clinical';

interface DashboardOverviewProps {
  stats: DashboardStats;
  recentPatients: PatientListItem[];
  recentActivity: AuditEvent[];
  loading: boolean;
  onAddPatient: () => void;
  onViewPatients: () => void;
  onUploadDocuments: () => void;
  onSelectPatient: (patientId: string) => void;
  onViewAuditLogs: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatRelative(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const min = Math.floor(diffMs / 60000);
    if (min < 1) return 'Just now';
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return formatDate(iso);
  } catch {
    return '';
  }
}

const ACTION_LABEL: Record<string, string> = {
  AUTH_LOGIN: 'Admin signed in',
  PATIENT_CREATED: 'Patient registered',
  PATIENT_UPDATED: 'Patient updated',
  PATIENT_DELETED: 'Patient deleted',
  DOCUMENT_UPLOAD: 'Document uploaded',
  DOCUMENT_DELETED: 'Document deleted',
  PIPELINE_RUN: 'Document processed',
  SUMMARY_GENERATED: 'Summary generated',
  CLAIM_VERIFIED: 'Claim verified',
  CLAIM_SUPPRESSED: 'Claim suppressed',
  SOURCE_ACCESSED: 'Evidence inspected',
  CONFLICT_DECISION: 'Conflict reviewed',
  QA_QUERY: 'Question answered',
  QA_ABSTENTION: 'Question abstained',
  QA_REFUSAL: 'Advice refused',
  INJECTION_NEUTRALIZED: 'Injection blocked',
  DISTRACTOR_QUARANTINED: 'Distractor isolated',
  FHIR_EXPORT: 'FHIR exported',
  SETTINGS_UPDATED: 'Settings updated',
  EVALUATION_RUN: 'Evaluation completed',
};

export function DashboardOverview({
  stats,
  recentPatients,
  recentActivity,
  loading,
  onAddPatient,
  onViewPatients,
  onUploadDocuments,
  onSelectPatient,
  onViewAuditLogs,
}: DashboardOverviewProps) {
  const kpiCards = [
    {
      label: 'Total Patients',
      value: stats.totalPatients,
      hint: 'Registered profiles',
      icon: Users,
      tone: 'text-blue-700 bg-blue-50',
    },
    {
      label: 'Total Medical Documents',
      value: stats.totalDocuments,
      hint: 'Stored originals',
      icon: FileText,
      tone: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Summaries Generated',
      value: stats.summariesGenerated,
      hint: 'Verified briefs',
      icon: FileCheck2,
      tone: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Pending Processing',
      value: stats.pendingDocuments,
      hint: 'Awaiting extraction',
      icon: Clock,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Verification Issues',
      value: stats.verificationIssues,
      hint: 'Suppressed or flagged',
      icon: AlertTriangle,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Conflicting Records',
      value: stats.conflictingRecords,
      hint: 'Needs clinician review',
      icon: GitCompare,
      tone: 'text-amber-700 bg-amber-50',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            Live hospital record statistics, recent patient registrations, and verification activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onUploadDocuments}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Documents
          </button>
          <button
            type="button"
            onClick={onViewPatients}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition"
          >
            View All Patients
          </button>
          <button
            type="button"
            onClick={onAddPatient}
            className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Patient
          </button>
        </div>
      </div>

      {/* 6 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">{card.label}</p>
                <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums tracking-tight">
                  {loading ? '—' : card.value}
                </p>
                <p className="mt-1 text-xs text-slate-400">{card.hint}</p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Split: Recent Patients + Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Recent Patients */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Patients</h2>
              <p className="text-xs text-slate-500 mt-0.5">Select a patient to view documents and verified summary.</p>
            </div>
            <button
              type="button"
              onClick={onViewPatients}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : recentPatients.length === 0 ? (
            <div className="p-10 text-center">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800">No patients registered yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Register a patient to begin uploading records and generating verified summaries.
              </p>
              <button
                type="button"
                onClick={onAddPatient}
                className="mt-4 h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
              >
                Add New Patient
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70">
                    <th className="py-3 px-5 text-xs font-medium text-slate-500">Patient</th>
                    <th className="py-3 px-4 text-xs font-medium text-slate-500">Patient ID</th>
                    <th className="py-3 px-4 text-xs font-medium text-slate-500">Age / Gender</th>
                    <th className="py-3 px-4 text-xs font-medium text-slate-500">Registered</th>
                    <th className="py-3 px-5 text-xs font-medium text-slate-500 text-right">Records</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentPatients.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPatient(p.id)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="text-sm font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">
                          {p.primaryComplaint || 'No complaint noted'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {p.syntheticId}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {p.age} yrs · {p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : 'Other'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDate(p.registeredAt)}
                      </td>
                      <td className="py-3.5 px-5 text-xs font-mono text-slate-700 text-right tabular-nums whitespace-nowrap">
                        {p.documentCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">Patients, uploads, summaries, and verification events.</p>
            </div>
            <button
              type="button"
              onClick={onViewAuditLogs}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Audit logs
            </button>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : recentActivity.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No recent activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {recentActivity.map((ev) => (
                <div key={ev.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      {ACTION_LABEL[ev.action] ?? ev.action}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatRelative(ev.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">{ev.object}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{ev.details}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

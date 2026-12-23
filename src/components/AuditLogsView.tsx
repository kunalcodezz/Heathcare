import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import type { AuditEvent } from '../types/clinical';

interface AuditLogsViewProps {
  events: AuditEvent[];
  loading: boolean;
}

const ACTION_OPTIONS = [
  'ALL',
  'AUTH_LOGIN',
  'PATIENT_CREATED',
  'PATIENT_UPDATED',
  'PATIENT_DELETED',
  'DOCUMENT_UPLOAD',
  'DOCUMENT_DELETED',
  'SUMMARY_GENERATED',
  'SOURCE_ACCESSED',
  'CONFLICT_DECISION',
  'QA_QUERY',
  'QA_ABSTENTION',
  'QA_REFUSAL',
  'INJECTION_NEUTRALIZED',
  'DISTRACTOR_QUARANTINED',
  'CLAIM_SUPPRESSED',
];

export function AuditLogsView({ events, loading }: AuditLogsViewProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      if (actionFilter !== 'ALL' && e.action !== actionFilter) return false;
      if (
        q &&
        !e.object.toLowerCase().includes(q) &&
        !e.details.toLowerCase().includes(q) &&
        !e.user.toLowerCase().includes(q) &&
        !e.action.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, search, actionFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Audit Logs</h1>
        <p className="text-sm text-slate-500 mt-1">
          Immutable record of patient changes, uploads, summary generation, questions asked, source accesses, and deletions.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, object, or details…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
        >
          {ACTION_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === 'ALL' ? 'All Event Types' : opt.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <History className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-800">No audit events match your filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="py-3 px-5 text-xs font-medium text-slate-500">Timestamp</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Event</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">User</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Object</th>
                  <th className="py-3 px-5 text-xs font-medium text-slate-500">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-5 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {ev.action.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      <div>{ev.user}</div>
                      {ev.userEmail && <div className="text-[11px] text-slate-400">{ev.userEmail}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 max-w-[200px] truncate">
                      {ev.object}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600 max-w-md leading-relaxed">
                      {ev.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

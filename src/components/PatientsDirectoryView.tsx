import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { PatientListItem } from '../types/clinical';

interface PatientsDirectoryViewProps {
  patients: PatientListItem[];
  loading: boolean;
  onAddPatient: () => void;
  onOpenPatient: (patientId: string) => void;
  onRefresh: () => Promise<void>;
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

export function PatientsDirectoryView({
  patients,
  loading,
  onAddPatient,
  onOpenPatient,
  onRefresh,
}: PatientsDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [editing, setEditing] = useState<PatientListItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBlood, setEditBlood] = useState('');
  const [editConditions, setEditConditions] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const [deleting, setDeleting] = useState<PatientListItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = patients.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.syntheticId.toLowerCase().includes(q)) {
        return false;
      }
      if (dateFilter && p.registeredAt.slice(0, 10) !== dateFilter) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : new Date(b.registeredAt).getTime() - new Date(a.registeredAt).getTime()
    );
  }, [patients, search, dateFilter, sortBy]);

  const openEdit = (p: PatientListItem) => {
    setEditing(p);
    setEditName(p.name);
    setEditPhone(p.contactNumber || '');
    setEditEmail(p.email || '');
    setEditBlood(p.bloodGroup || '');
    setEditConditions(p.primaryComplaint || '');
    setFeedbackError(null);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditSaving(true);
    setFeedbackError(null);
    try {
      const resp = await authFetch(`/api/patients/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editName.trim(),
          contactNumber: editPhone.trim(),
          email: editEmail.trim(),
          bloodGroup: editBlood,
          knownConditions: editConditions.trim(),
        }),
      });
      if (!resp.ok) {
        const d = (await resp.json()) as { error?: string };
        throw new Error(d.error || 'Update failed.');
      }
      setEditing(null);
      await onRefresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to update patient.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setFeedbackError(null);
    try {
      const resp = await authFetch(`/api/patients/${deleting.id}`, {
        method: 'DELETE',
      });
      if (!resp.ok) {
        const d = (await resp.json()) as { error?: string };
        throw new Error(d.error || 'Delete failed.');
      }
      setDeleting(null);
      await onRefresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to delete patient.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderSummaryStatus = (p: PatientListItem) => {
    if (p.summaryStatus === 'generated') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium whitespace-nowrap">
          Verified ({p.supportedClaims}/{p.totalClaims})
        </span>
      );
    }
    if (p.summaryStatus === 'pending') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-medium whitespace-nowrap">
          Ready to generate
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-medium whitespace-nowrap">
        No documents
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Patient Directory</h1>
          <p className="text-sm text-slate-500 mt-1">
            Search, filter, update, and manage all registered synthetic patient records.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddPatient}
          className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add New Patient
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or patient ID…"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by registration date"
            className="h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-700 focus:border-blue-600 focus:outline-none tabular-nums"
          />

          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Clear date
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'recent' ? 'name' : 'recent'))}
            className="h-10 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
            {sortBy === 'recent' ? 'Recently Added' : 'Name (A–Z)'}
          </button>

          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Card view"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {feedbackError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {feedbackError}
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">
            {patients.length === 0 ? 'No patients registered yet' : 'No matching patients found'}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {patients.length === 0
              ? 'Add your first patient to start uploading records and generating verified clinical summaries.'
              : 'Try adjusting your search query or clearing the registration date filter.'}
          </p>
          {patients.length === 0 && (
            <button
              type="button"
              onClick={onAddPatient}
              className="mt-5 h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium cursor-pointer"
            >
              Add First Patient
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="py-3 px-5 text-xs font-medium text-slate-500">Patient Name</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Patient ID</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Age / Gender</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Registered</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500 text-right">Documents</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Summary Status</th>
                  <th className="py-3 px-5 text-xs font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <button
                        type="button"
                        onClick={() => onOpenPatient(p.id)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[220px]">
                          {p.primaryComplaint || '—'}
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {p.syntheticId}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {p.age} yrs · {p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : 'Other'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDate(p.registeredAt)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-700 text-right tabular-nums">
                      {p.documentCount}
                    </td>
                    <td className="py-3.5 px-4">{renderSummaryStatus(p)}</td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenPatient(p.id)}
                          title="Open profile"
                          className="p-2 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit patient"
                          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(p)}
                          title="Delete patient"
                          className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{p.name}</h3>
                    <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                      {p.syntheticId} · {p.age} yrs · {p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : 'Other'}
                    </p>
                  </div>
                  {renderSummaryStatus(p)}
                </div>
                <p className="text-xs text-slate-600 mt-3 line-clamp-2">
                  {p.primaryComplaint || 'No primary condition documented yet.'}
                </p>
                <div className="mt-3 text-xs text-slate-500 flex items-center gap-3 tabular-nums">
                  <span>{p.documentCount} documents</span>
                  <span>·</span>
                  <span>Registered {formatDate(p.registeredAt)}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPatient(p.id)}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  Open Profile
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(p)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Edit Patient · {editing.syntheticId}</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contact Number</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Blood Group</label>
                  <input
                    type="text"
                    value={editBlood}
                    onChange={(e) => setEditBlood(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Known Conditions / Notes</label>
                <textarea
                  rows={3}
                  value={editConditions}
                  onChange={(e) => setEditConditions(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
                >
                  {editSaving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleting && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Delete patient record?</h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  This permanently removes <span className="font-semibold">{deleting.name}</span> ({deleting.syntheticId}) along with {deleting.documentCount} uploaded document(s), extracted spans, summary, and Q&A history from the database. This action is recorded in the audit log.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                disabled={deleteBusy}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleteBusy}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
              >
                {deleteBusy ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { CheckCircle2, Database, ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { AdminUserProfile } from '../types/clinical';

interface SettingsViewProps {
  profile: AdminUserProfile | null;
  onProfileUpdated: (profile: AdminUserProfile) => void;
  onSamplesRestored: () => Promise<void>;
}

export function SettingsView({
  profile,
  onProfileUpdated,
  onSamplesRestored,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [hospitalName, setHospitalName] = useState(profile?.hospitalName ?? 'St. Jude Clinical Center');
  const [retentionDays, setRetentionDays] = useState(String(profile?.retentionDays ?? 365));
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const resp = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          hospitalName: hospitalName.trim(),
          retentionDays: Number(retentionDays),
        }),
      });
      const data = (await resp.json()) as { user?: AdminUserProfile; error?: string };
      if (!resp.ok || !data.user) {
        throw new Error(data.error || 'Failed to save settings.');
      }
      onProfileUpdated(data.user);
      setMessage('Workspace settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreSamples = async () => {
    setRestoring(true);
    setMessage(null);
    setError(null);
    try {
      const resp = await authFetch('/api/settings/restore-samples', { method: 'POST' });
      const data = (await resp.json()) as { count?: number; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Could not restore sample cases.');
      await onSamplesRestored();
      setMessage(
        data.count
          ? `Restored ${data.count} synthetic sample patient case(s).`
          : 'Sample synthetic cases are already present.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500 mt-1">
          Administrator profile, hospital facility preferences, and synthetic data retention controls.
        </p>
      </div>

      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
          <h2 className="text-sm font-semibold text-slate-900">Administrator & Facility</h2>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Signed-in Email</label>
            <input
              type="email"
              readOnly
              value={profile?.email ?? ''}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Administrator Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Facility Name</label>
            <input
              type="text"
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Document Retention Window (days)
            </label>
            <input
              type="number"
              min={30}
              max={3650}
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
              className="w-40 h-10 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Preferences'}
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Synthetic Sample Cases</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Restore the synthetic reference cases (Ravi Menon with 12 mixed records including a multi-page discharge PDF, scanned prescription, prompt-injection note, and patient-mismatch distractor; plus Priya Menon) if they were deleted during testing.
            </p>
            <button
              type="button"
              disabled={restoring}
              onClick={handleRestoreSamples}
              className="mt-3 h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
            >
              {restoring ? 'Restoring…' : 'Restore Sample Cases'}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-950 leading-relaxed">
          <p className="font-semibold">Safety & Privacy Policy</p>
          <p className="mt-1">
            This prototype is intended strictly for synthetic patient records and is not a certified medical device. It does not issue diagnoses, treatment recommendations, or medication dosing advice. AI-generated outputs always require review by a qualified healthcare professional.
          </p>
        </div>
      </div>
    </div>
  );
}

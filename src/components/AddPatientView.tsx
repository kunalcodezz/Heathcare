import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, UserPlus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { PatientRecord } from '../types/clinical';

interface AddPatientViewProps {
  onCancel: () => void;
  onCreated: (patient: PatientRecord) => void;
}

function calculateAge(dob: string): number {
  if (!dob) return 0;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return 0;
  const now = new Date();
  let age = now.getFullYear() - parsed.getFullYear();
  const m = now.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < parsed.getDate())) {
    age--;
  }
  return Math.max(0, Math.min(130, age));
}

export function AddPatientView({ onCancel, onCreated }: AddPatientViewProps) {
  const [patientCode, setPatientCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');

  const [knownConditions, setKnownConditions] = useState('');
  const [existingAllergies, setExistingAllergies] = useState('');
  const [previousHistory, setPreviousHistory] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const computedAge = dateOfBirth ? calculateAge(dateOfBirth) : '';

  const loadNextCode = async () => {
    try {
      const resp = await authFetch('/api/patients/next-code');
      if (resp.ok) {
        const data = (await resp.json()) as { patientCode: string };
        setPatientCode(data.patientCode);
      }
    } catch {
      // Fallback preview generated server-side on submit if needed
    }
  };

  useEffect(() => {
    loadNextCode();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!fullName.trim()) {
      setError('Full Name is required.');
      return;
    }
    if (!dateOfBirth) {
      setError('Date of Birth is required to calculate age.');
      return;
    }

    setSaving(true);
    try {
      const resp = await authFetch('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          patientCode: patientCode.trim() || undefined,
          dateOfBirth,
          age: calculateAge(dateOfBirth),
          gender,
          contactNumber: contactNumber.trim(),
          email: email.trim(),
          address: address.trim(),
          bloodGroup,
          knownConditions: knownConditions.trim(),
          existingAllergies: existingAllergies.trim(),
          previousHistory: previousHistory.trim(),
          emergencyContact: emergencyContact.trim(),
        }),
      });
      const data = (await resp.json()) as { patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) {
        throw new Error(data.error || 'Could not save patient record.');
      }
      setSuccessMsg(`Patient ${data.patient.name} (${data.patient.syntheticId}) registered successfully.`);
      setTimeout(() => {
        onCreated(data.patient!);
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save patient.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Add Patient</h1>
        <p className="text-sm text-slate-500 mt-1">
          Register a new synthetic patient profile. Empty optional fields are never turned into inferred medical facts.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Patient Information Card */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
            <h2 className="text-sm font-semibold text-slate-900">Patient Information</h2>
            <p className="text-xs text-slate-500 mt-0.5">Core identity and contact details.</p>
          </div>
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Arjun Nair"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Patient ID (Auto-generated)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={patientCode}
                  readOnly
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono text-slate-700 tabular-nums"
                />
                <button
                  type="button"
                  onClick={loadNextCode}
                  title="Generate another unique ID"
                  className="h-10 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Date of Birth <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Age (Calculated)
                </label>
                <input
                  type="text"
                  readOnly
                  value={computedAge !== '' ? `${computedAge} yrs` : '—'}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Gender <span className="text-red-500">*</span>
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Contact Number</label>
              <input
                type="tel"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="+91 98450 00000"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="patient@synthetic.local"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-4 gap-5">
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street address, city, postal code (synthetic)"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Blood Group <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                >
                  <option value="">Not recorded</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Medical Information Card */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
            <h2 className="text-sm font-semibold text-slate-900">Medical Information (Optional)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Leave blank if undocumented. The copilot will never fabricate facts from empty fields.
            </p>
          </div>
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Known Medical Conditions
              </label>
              <textarea
                rows={3}
                value={knownConditions}
                onChange={(e) => setKnownConditions(e.target.value)}
                placeholder="Documented conditions if provided at intake..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Existing Allergies
              </label>
              <textarea
                rows={3}
                value={existingAllergies}
                onChange={(e) => setExistingAllergies(e.target.value)}
                placeholder="Leave blank if allergy history is not documented..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Previous Medical History
              </label>
              <textarea
                rows={3}
                value={previousHistory}
                onChange={(e) => setPreviousHistory(e.target.value)}
                placeholder="Prior surgeries, hospitalizations, discontinued meds..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Emergency Contact
              </label>
              <input
                type="text"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Name, relation, phone number"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-10 px-5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Patient'}
          </button>
        </div>
      </form>
    </div>
  );
}

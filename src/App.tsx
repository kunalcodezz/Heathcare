import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileCheck2,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase';
import type {
  AdminUserProfile,
  AuditEvent,
  DashboardStats,
  GlobalDocumentItem,
  GlobalSummaryItem,
  PatientListItem,
  PatientRecord,
  QAMessage,
} from './types/clinical';
import { ClinicianAuthGate } from './components/ClinicianAuthGate';
import { DashboardOverview } from './components/DashboardOverview';
import { AddPatientView } from './components/AddPatientView';
import { PatientsDirectoryView } from './components/PatientsDirectoryView';
import { PatientProfileView, type PatientTab } from './components/PatientProfileView';
import { MedicalDocumentsHub } from './components/MedicalDocumentsHub';
import { ClinicalSummariesHub } from './components/ClinicalSummariesHub';
import { AuditLogsView } from './components/AuditLogsView';
import { SettingsView } from './components/SettingsView';

type AdminRoute =
  | 'dashboard'
  | 'add-patient'
  | 'patients'
  | 'patient-profile'
  | 'documents'
  | 'summaries'
  | 'audit'
  | 'settings';

const EMPTY_STATS: DashboardStats = {
  totalPatients: 0,
  totalDocuments: 0,
  summariesGenerated: 0,
  pendingDocuments: 0,
  verificationIssues: 0,
  conflictingRecords: 0,
};

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<AdminUserProfile | null>(null);

  const [route, setRoute] = useState<AdminRoute>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditEvent[]>([]);
  const [documents, setDocuments] = useState<GlobalDocumentItem[]>([]);
  const [summaries, setSummaries] = useState<GlobalSummaryItem[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  const [selectedPatient, setSelectedPatient] = useState<PatientRecord | null>(null);
  const [selectedPatientTab, setSelectedPatientTab] = useState<PatientTab>('overview');
  const [qaMessages, setQaMessages] = useState<QAMessage[]>([]);

  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setSelectedPatient(null);
        setRoute('dashboard');
      }
    });
    return () => unsub();
  }, []);

  const loadDashboardAndLists = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setGlobalError(null);
    try {
      const [meRes, dashRes, patRes, docRes, sumRes, auditRes] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/dashboard'),
        authFetch('/api/patients'),
        authFetch('/api/documents'),
        authFetch('/api/summaries'),
        authFetch('/api/audit'),
      ]);

      if (!dashRes.ok) {
        throw new Error('Could not load dashboard data from the database.');
      }

      if (meRes.ok) {
        const meData = (await meRes.json()) as { user: AdminUserProfile };
        setProfile(meData.user);
      }

      const dashData = (await dashRes.json()) as {
        stats: DashboardStats;
        recentPatients: PatientListItem[];
        recentActivity: AuditEvent[];
      };
      setStats(dashData.stats);
      setRecentActivity(dashData.recentActivity);

      if (patRes.ok) {
        const patData = (await patRes.json()) as { patients: PatientListItem[] };
        setPatients(patData.patients);
      }
      if (docRes.ok) {
        const docData = (await docRes.json()) as { documents: GlobalDocumentItem[] };
        setDocuments(docData.documents);
      }
      if (sumRes.ok) {
        const sumData = (await sumRes.json()) as { summaries: GlobalSummaryItem[] };
        setSummaries(sumData.summaries);
      }
      if (auditRes.ok) {
        const auditData = (await auditRes.json()) as { events: AuditEvent[] };
        setAuditEvents(auditData.events);
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to reach clinical database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      authFetch('/api/auth/session-log', { method: 'POST' }).catch(() => {});
      loadDashboardAndLists();
    }
  }, [firebaseUser, loadDashboardAndLists]);

  const openPatientProfile = async (patientId: string, initialTab: PatientTab = 'overview') => {
    setMobileNavOpen(false);
    setGlobalError(null);
    try {
      const resp = await authFetch(`/api/patients/${patientId}`);
      const data = (await resp.json()) as {
        patient?: PatientRecord;
        qaMessages?: QAMessage[];
        error?: string;
      };
      if (!resp.ok || !data.patient) {
        throw new Error(data.error || 'Could not load patient profile.');
      }
      setSelectedPatient(data.patient);
      setSelectedPatientTab(initialTab);
      setQaMessages(data.qaMessages ?? []);
      setRoute('patient-profile');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to open patient.');
    }
  };

  const handleLogout = async () => {
    setMobileNavOpen(false);
    await logOut();
  };

  const navItems: Array<{ id: AdminRoute; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'add-patient', label: 'Add Patient', icon: UserPlus },
    { id: 'patients', label: 'View Patients', icon: Users },
    { id: 'documents', label: 'Medical Documents', icon: FileText },
    { id: 'summaries', label: 'Clinical Summaries', icon: FileCheck2 },
    { id: 'audit', label: 'Audit Logs', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex items-center justify-center">
        <p className="text-sm text-slate-600">Loading administrator workspace…</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <ClinicianAuthGate />;
  }

  const adminInitials = (profile?.displayName || firebaseUser.email || 'AD')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = () => (
    <div className="h-full flex flex-col bg-white border-r border-slate-200">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-3 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-blue-700 flex items-center justify-center shrink-0">
          <FileCheck2 className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 truncate leading-tight">
            Clinical Copilot
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {profile?.hospitalName ?? 'Admin Console'}
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            route === item.id || (item.id === 'patients' && route === 'patient-profile');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setRoute(item.id);
                setMobileNavOpen(false);
                if (item.id === 'dashboard' || item.id === 'patients' || item.id === 'documents' || item.id === 'summaries' || item.id === 'audit') {
                  loadDashboardAndLists();
                }
              }}
              className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800 border border-blue-100'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
        <div className="px-3 py-2 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {adminInitials}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName ?? 'Administrator'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">{firebaseUser.email}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-9 px-3 rounded-lg text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 flex items-center gap-2.5 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
            <div className="relative w-64 max-w-[80vw] h-full shadow-xl">
              {renderSidebarContent()}
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile Top Header */}
          <header className="lg:hidden h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900">Source-Verified Copilot</span>
            <div className="w-7" />
          </header>

          <main className="flex-1 p-5 sm:p-8 max-w-[1440px] w-full mx-auto">
            {globalError && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
                <span>{globalError}</span>
                <button
                  type="button"
                  onClick={loadDashboardAndLists}
                  className="text-xs font-semibold text-red-900 underline cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {route === 'dashboard' && (
              <DashboardOverview
                stats={stats}
                recentPatients={patients.slice(0, 6)}
                recentActivity={recentActivity}
                loading={loading}
                onAddPatient={() => setRoute('add-patient')}
                onViewPatients={() => setRoute('patients')}
                onUploadDocuments={() => setRoute('documents')}
                onSelectPatient={(id) => openPatientProfile(id, 'overview')}
                onViewAuditLogs={() => setRoute('audit')}
              />
            )}

            {route === 'add-patient' && (
              <AddPatientView
                onCancel={() => setRoute('patients')}
                onCreated={async (created) => {
                  await loadDashboardAndLists();
                  setSelectedPatient(created);
                  setSelectedPatientTab('overview');
                  setQaMessages([]);
                  setRoute('patient-profile');
                }}
              />
            )}

            {route === 'patients' && (
              <PatientsDirectoryView
                patients={patients}
                loading={loading}
                onAddPatient={() => setRoute('add-patient')}
                onOpenPatient={(id) => openPatientProfile(id, 'overview')}
                onRefresh={loadDashboardAndLists}
              />
            )}

            {route === 'patient-profile' && selectedPatient && (
              <PatientProfileView
                patient={selectedPatient}
                qaMessages={qaMessages}
                initialTab={selectedPatientTab}
                onBack={() => {
                  loadDashboardAndLists();
                  setRoute('patients');
                }}
                onPatientUpdated={(updated) => setSelectedPatient(updated)}
                onQaAdded={(msg) => setQaMessages((prev) => [msg, ...prev])}
                onRefreshDashboard={loadDashboardAndLists}
              />
            )}

            {route === 'documents' && (
              <MedicalDocumentsHub
                documents={documents}
                patients={patients}
                loading={loading}
                onRefresh={loadDashboardAndLists}
                onOpenPatient={(id, tab) => openPatientProfile(id, tab ?? 'documents')}
              />
            )}

            {route === 'summaries' && (
              <ClinicalSummariesHub
                summaries={summaries}
                loading={loading}
                onOpenSummary={(id, tab) => openPatientProfile(id, tab)}
              />
            )}

            {route === 'audit' && <AuditLogsView events={auditEvents} loading={loading} />}

            {route === 'settings' && (
              <SettingsView
                profile={profile}
                onProfileUpdated={(u) => setProfile(u)}
                onSamplesRestored={loadDashboardAndLists}
              />
            )}
          </main>
      </div>
    </div>
  );
}

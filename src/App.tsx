import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {onAuthStateChanged, sendEmailVerification, signOut} from 'firebase/auth';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarCheck2,
  CalendarDays,
  Compass,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {AuthScreen} from './components/AuthScreen';
import {ConfidentialGateModal} from './components/ConfidentialGateModal';
import {IoExpertLogo} from './components/IoExpertLogo';
import {PWAInstallButton} from './components/PWAInstallButton';
import {AcademicYearsView} from './components/views/AcademicYearsView';
import {ActivitiesView} from './components/views/ActivitiesView';
import {AssistantView} from './components/views/AssistantView';
import {CareersView} from './components/views/CareersView';
import {ClassesView} from './components/views/ClassesView';
import {DashboardView} from './components/views/DashboardView';
import {EstablishmentsView} from './components/views/EstablishmentsView';
import {InterviewsView} from './components/views/InterviewsView';
import {ModulesOverviewView} from './components/views/ModulesOverviewView';
import {NationalAdminView} from './components/views/NationalAdminView';
import {OrientationView} from './components/views/OrientationView';
import {ProfileView} from './components/views/ProfileView';
import {ReportsView} from './components/views/ReportsView';
import {SettingsView} from './components/views/SettingsView';
import {StudentsView} from './components/views/StudentsView';
import {
  ensureProfileExists,
  ensureSubscriptionExists,
  getLastAutoLocalSnapshot,
  localDb,
  recordVerifiedSubscriptionLocal,
  requestPersistentLocalStorage,
  saveAutoLocalSnapshot,
  upsertPaymentTransactionLocal,
} from './db/localDb';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {
  createDefaultFreeSubscription,
  generateDeterministicLicenseKey,
  getPlanPriceFcfa,
} from './lib/billing';
import {auth, isFirebaseConfigured, runStartupConnectionCheck} from './lib/firebase';
import {
  canAccessEstablishment,
  canAdminViewStudents,
  normalizeEmail,
  resolveEffectiveAuthorization,
} from './lib/rbac';
import {isSupabaseConfigured, supabaseClient} from './lib/supabase';
import {
  isAnyCloudConfigured,
  loadAutoSyncPrefs,
  resolveSyncConflict,
  retryFailedQueueItem,
  runCloudSync,
  saveAutoSyncPrefs,
} from './lib/syncEngine';
import type {
  AuthMode,
  AutoSyncPreferences,
  InspectorProfile,
  NavSection,
  PaymentTransaction,
  ServiceHealth,
  Student,
  SubscriptionRecord,
  SyncConflictResolution,
  SyncTrigger,
  WaveStatusInfo,
} from './types/domain';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

const NAV_ITEMS: {id: NavSection; label: string; shortLabel: string; icon: typeof LayoutDashboard}[] = [
  {id: 'dashboard', label: 'Tableau de bord', shortLabel: 'Accueil', icon: LayoutDashboard},
  {id: 'establishments', label: 'Établissements', shortLabel: 'Établ.', icon: Building2},
  {id: 'academic-years', label: 'Années scolaires', shortLabel: 'Années', icon: CalendarDays},
  {id: 'classes', label: 'Classes & niveaux', shortLabel: 'Classes', icon: GraduationCap},
  {id: 'students', label: 'Élèves', shortLabel: 'Élèves', icon: Users},
  {id: 'interviews', label: 'Entretiens', shortLabel: 'Entretiens', icon: MessageSquareText},
  {id: 'orientation', label: 'Orientation scolaire', shortLabel: 'Orient.', icon: Compass},
  {id: 'careers', label: 'Métiers & formations', shortLabel: 'Métiers', icon: Briefcase},
  {id: 'activities', label: 'Activités pro.', shortLabel: 'Activ.', icon: CalendarCheck2},
  {id: 'reports', label: 'Rapports', shortLabel: 'Rapports', icon: FileText},
  {id: 'assistant', label: 'Assistant & RAG', shortLabel: 'Assistant', icon: Sparkles},
  {id: 'modules', label: 'Modules & SQL', shortLabel: 'Modules', icon: Layers},
  {id: 'profile', label: 'Profil Inspecteur', shortLabel: 'Profil', icon: UserCircle2},
  {id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: Settings},
];

const DEFAULT_HEALTH: ServiceHealth = {
  serverOnline: false,
  geminiConfigured: false,
  supabaseServerConfigured: false,
  waveConfigured: false,
  checkedAt: null,
};

const DEFAULT_WAVE_STATUS: WaveStatusInfo = {
  configured: false,
  signingSecretConfigured: false,
  webhookSecretConfigured: false,
  supabaseServiceConfigured: false,
  mode: 'missing_keys',
  apiBaseUrl: 'https://api.wave.com',
};

export default function App() {
  const isOnline = useOnlineStatus();
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState<InspectorProfile | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('local');
  const [firebaseEmailVerified, setFirebaseEmailVerified] = useState(true);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [serviceHealth, setServiceHealth] = useState<ServiceHealth>(DEFAULT_HEALTH);
  const [waveStatus, setWaveStatus] = useState<WaveStatusInfo>(DEFAULT_WAVE_STATUS);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Clé AES-GCM de déchiffrement des notes confidentielles : mémoire vive uniquement
  const [confidentialKey, setConfidentialKey] = useState<CryptoKey | null>(null);
  const [confidentialModalOpen, setConfidentialModalOpen] = useState(false);
  const [prefillInterviewStudent, setPrefillInterviewStudent] = useState<Student | null>(null);

  // Stockage hybride : préférences de sync auto, stockage persistant & snapshot local
  const [autoSyncPrefs, setAutoSyncPrefs] = useState<AutoSyncPreferences>(() => loadAutoSyncPrefs());
  const [storageInfo, setStorageInfo] = useState<{
    persisted: boolean;
    usageBytes: number | null;
    quotaBytes: number | null;
  }>({persisted: false, usageBytes: null, quotaBytes: null});
  const [lastSnapshot, setLastSnapshot] = useState<{
    savedAt: string;
    totalRecords: number;
    deviceLabel: string;
  } | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'sync' | 'plans' | undefined>(undefined);
  const prevPendingCountRef = useRef<number>(0);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({message, tone});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const fetchHealth = useCallback(async () => {
    try {
      const [healthRes, waveRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/payments/wave/status').catch(() => null),
      ]);
      if (healthRes.ok) {
        const data = await healthRes.json();
        setServiceHealth({
          serverOnline: true,
          geminiConfigured: Boolean(data.geminiConfigured),
          supabaseServerConfigured: Boolean(data.supabaseServerConfigured),
          waveConfigured: Boolean(data.waveConfigured),
          checkedAt: new Date().toISOString(),
        });
      }
      if (waveRes && waveRes.ok) {
        const w = await waveRes.json();
        setWaveStatus({
          configured: Boolean(w.configured),
          signingSecretConfigured: Boolean(w.signingSecretConfigured),
          webhookSecretConfigured: Boolean(w.webhookSecretConfigured),
          supabaseServiceConfigured: Boolean(w.supabaseServiceConfigured),
          mode: w.mode === 'live_ready' ? 'live_ready' : 'missing_keys',
          apiBaseUrl: typeof w.apiBaseUrl === 'string' ? w.apiBaseUrl : 'https://api.wave.com',
        });
      }
    } catch {
      setServiceHealth((prev) => ({...prev, serverOnline: false, checkedAt: new Date().toISOString()}));
    }
  }, []);

  // Test initial Firestore + restauration de session (Firebase Auth, Supabase, puis coffre local)
  useEffect(() => {
    let active = true;
    runStartupConnectionCheck();
    void fetchHealth();

    const restoreFallback = async () => {
      if (isSupabaseConfigured && supabaseClient) {
        const {data} = await supabaseClient.auth.getSession();
        const user = data?.session?.user;
        if (user && active) {
          const p = await ensureProfileExists(user.id, user.email ?? '', {
            first_name: (user.user_metadata?.first_name as string) ?? '',
            last_name: (user.user_metadata?.last_name as string) ?? '',
            drena: (user.user_metadata?.drena as string) ?? '',
          });
          setProfile(p);
          setAuthMode('supabase');
          return true;
        }
      }

      const localMeta = await localDb.app_meta.get('active_local_session_owner');
      if (localMeta?.value && active) {
        const p = await localDb.profiles.get(localMeta.value);
        if (p) {
          setProfile(p);
          setAuthMode('local');
          return true;
        }
      }
      return false;
    };

    if (isFirebaseConfigured) {
      let resolvedOnce = false;
      const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
        void (async () => {
          try {
            if (fbUser && active) {
              const parts = (fbUser.displayName ?? '').trim().split(/\s+/);
              const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '';
              const last = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
              const p = await ensureProfileExists(fbUser.uid, fbUser.email ?? '', {
                first_name: first,
                last_name: last,
                avatar_url: fbUser.photoURL ?? '',
              });
              if (active) {
                setProfile(p);
                setAuthMode('firebase');
                setFirebaseEmailVerified(Boolean(fbUser.emailVerified));
              }
            } else if (!resolvedOnce) {
              await restoreFallback();
            }
          } finally {
            resolvedOnce = true;
            if (active) setBooting(false);
          }
        })();
      });
      return () => {
        active = false;
        unsubscribe();
      };
    }

    void restoreFallback().finally(() => {
      if (active) setBooting(false);
    });
    return () => {
      active = false;
    };
  }, [fetchHealth]);

  const ownerId = profile?.id ?? '';

  const userAuthorizations = useLiveQuery(
    async () =>
      ownerId ? localDb.user_authorizations.filter((a) => !a.deleted_at).toArray() : [],
    [ownerId],
    []
  );

  const allProfiles = useLiveQuery(
    async () => (ownerId ? localDb.profiles.toArray() : []),
    [ownerId],
    []
  );

  const currentUserAuthz = useMemo(() => {
    if (!profile) return null;
    const emailNorm = normalizeEmail(profile.email);
    return (
      userAuthorizations.find((a) => a.user_id === profile.id) ??
      userAuthorizations.find((a) => Boolean(emailNorm) && normalizeEmail(a.email) === emailNorm) ??
      null
    );
  }, [profile, userAuthorizations]);

  const effectiveAuthz = useMemo(
    () => resolveEffectiveAuthorization(profile, authMode, currentUserAuthz),
    [profile, authMode, currentUserAuthz]
  );

  const rawEstablishments = useLiveQuery(
    async () =>
      ownerId ? localDb.establishments.filter((e) => !e.deleted_at).sortBy('name') : [],
    [ownerId],
    []
  );

  const establishments = useMemo(
    () =>
      rawEstablishments.filter((est) =>
        canAccessEstablishment(effectiveAuthz, est, authMode, ownerId)
      ),
    [rawEstablishments, effectiveAuthz, authMode, ownerId]
  );

  const allowedEstIds = useMemo(
    () => new Set(establishments.map((e) => e.id)),
    [establishments]
  );
  const canViewStudentData = canAdminViewStudents(effectiveAuthz);

  const rawClasses = useLiveQuery(
    async () => (ownerId ? localDb.classes.filter((c) => !c.deleted_at).sortBy('name') : []),
    [ownerId],
    []
  );

  const classes = useMemo(
    () => rawClasses.filter((c) => allowedEstIds.has(c.establishment_id)),
    [rawClasses, allowedEstIds]
  );

  const rawStudents = useLiveQuery(
    async () =>
      ownerId ? localDb.students.filter((s) => !s.deleted_at).sortBy('last_name') : [],
    [ownerId],
    []
  );

  const students = useMemo(
    () =>
      canViewStudentData
        ? rawStudents.filter((s) => allowedEstIds.has(s.establishment_id))
        : [],
    [rawStudents, allowedEstIds, canViewStudentData]
  );

  const visibleStudentEstById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of rawStudents) {
      if (allowedEstIds.has(s.establishment_id)) {
        map.set(s.id, s.establishment_id);
      }
    }
    return map;
  }, [rawStudents, allowedEstIds]);

  const rawInterviews = useLiveQuery(
    async () =>
      ownerId
        ? localDb.interviews.filter((iv) => !iv.deleted_at).reverse().sortBy('interview_date')
        : [],
    [ownerId],
    []
  );

  const interviews = useMemo(
    () =>
      canViewStudentData
        ? rawInterviews.filter((iv) =>
            iv.establishment_id ? allowedEstIds.has(iv.establishment_id) : iv.owner_id === ownerId
          )
        : [],
    [rawInterviews, allowedEstIds, canViewStudentData, ownerId]
  );

  const visibleInterviewIds = useMemo(
    () => new Set(interviews.map((i) => i.id)),
    [interviews]
  );

  const rawFollowups = useLiveQuery(
    async () =>
      ownerId ? localDb.interview_followups.filter((f) => !f.deleted_at).toArray() : [],
    [ownerId],
    []
  );

  const followups = useMemo(
    () =>
      canViewStudentData
        ? rawFollowups.filter((f) =>
            f.establishment_id
              ? allowedEstIds.has(f.establishment_id)
              : visibleInterviewIds.has(f.interview_id)
          )
        : [],
    [rawFollowups, allowedEstIds, visibleInterviewIds, canViewStudentData]
  );

  const rawSchoolResults = useLiveQuery(
    async () => (ownerId ? localDb.school_results.filter((r) => !r.deleted_at).toArray() : []),
    [ownerId],
    []
  );

  const schoolResults = useMemo(
    () =>
      canViewStudentData
        ? rawSchoolResults.filter((r) => {
            const estId = r.establishment_id ?? visibleStudentEstById.get(r.student_id);
            return Boolean(estId && allowedEstIds.has(estId));
          })
        : [],
    [rawSchoolResults, allowedEstIds, visibleStudentEstById, canViewStudentData]
  );

  const rawOrientationChoices = useLiveQuery(
    async () =>
      ownerId ? localDb.orientation_choices.filter((c) => !c.deleted_at).toArray() : [],
    [ownerId],
    []
  );

  const orientationChoices = useMemo(
    () =>
      canViewStudentData
        ? rawOrientationChoices.filter((c) => {
            const estId = c.establishment_id ?? visibleStudentEstById.get(c.student_id);
            return Boolean(estId && allowedEstIds.has(estId));
          })
        : [],
    [rawOrientationChoices, allowedEstIds, visibleStudentEstById, canViewStudentData]
  );

  const rawOrientationDecisions = useLiveQuery(
    async () =>
      ownerId ? localDb.orientation_decisions.filter((d) => !d.deleted_at).toArray() : [],
    [ownerId],
    []
  );

  const orientationDecisions = useMemo(
    () =>
      canViewStudentData
        ? rawOrientationDecisions.filter((d) => {
            const estId = d.establishment_id ?? visibleStudentEstById.get(d.student_id);
            return Boolean(estId && allowedEstIds.has(estId));
          })
        : [],
    [rawOrientationDecisions, allowedEstIds, visibleStudentEstById, canViewStudentData]
  );

  const rawAssignments = useLiveQuery(
    async () => (ownerId ? localDb.assignments.filter((a) => !a.deleted_at).toArray() : []),
    [ownerId],
    []
  );

  const assignments = useMemo(
    () =>
      canViewStudentData
        ? rawAssignments.filter((a) => {
            const estId = a.establishment_id ?? visibleStudentEstById.get(a.student_id);
            return Boolean(estId && allowedEstIds.has(estId));
          })
        : [],
    [rawAssignments, allowedEstIds, visibleStudentEstById, canViewStudentData]
  );

  const rawReorientations = useLiveQuery(
    async () => (ownerId ? localDb.reorientations.filter((r) => !r.deleted_at).toArray() : []),
    [ownerId],
    []
  );

  const reorientations = useMemo(
    () =>
      canViewStudentData
        ? rawReorientations.filter((r) => {
            const estId = r.establishment_id ?? visibleStudentEstById.get(r.student_id);
            return Boolean(estId && allowedEstIds.has(estId));
          })
        : [],
    [rawReorientations, allowedEstIds, visibleStudentEstById, canViewStudentData]
  );

  const rawAcademicYears = useLiveQuery(
    async () => (ownerId ? localDb.academic_years.filter((y) => !y.deleted_at).toArray() : []),
    [ownerId],
    []
  );

  const academicYears = useMemo(() => {
    const referencedYearIds = new Set<string>();
    for (const c of classes) referencedYearIds.add(c.academic_year_id);
    for (const s of students) if (s.academic_year_id) referencedYearIds.add(s.academic_year_id);
    return rawAcademicYears.filter(
      (y) => y.owner_id === ownerId || referencedYearIds.has(y.id) || effectiveAuthz.isNationalAdmin
    );
  }, [rawAcademicYears, classes, students, ownerId, effectiveAuthz.isNationalAdmin]);

  const occupations = useLiveQuery(
    async () =>
      ownerId
        ? localDb.occupations
            .where('owner_id')
            .equals(ownerId)
            .and((o) => !o.deleted_at)
            .sortBy('title')
        : [],
    [ownerId],
    []
  );

  const trainingPrograms = useLiveQuery(
    async () =>
      ownerId
        ? localDb.training_programs
            .where('owner_id')
            .equals(ownerId)
            .and((t) => !t.deleted_at)
            .sortBy('program_name')
        : [],
    [ownerId],
    []
  );

  const rawActivities = useLiveQuery(
    async () =>
      ownerId
        ? localDb.activities.filter((a) => !a.deleted_at).reverse().sortBy('activity_date')
        : [],
    [ownerId],
    []
  );

  const activities = useMemo(
    () =>
      rawActivities.filter((a) =>
        a.establishment_id
          ? canViewStudentData && allowedEstIds.has(a.establishment_id)
          : a.owner_id === ownerId ||
            (effectiveAuthz.isNationalAdmin &&
              effectiveAuthz.permissions.includes('supervision_nationale'))
      ),
    [rawActivities, allowedEstIds, canViewStudentData, ownerId, effectiveAuthz]
  );

  const rawReports = useLiveQuery(
    async () =>
      ownerId ? localDb.reports.filter((r) => !r.deleted_at).reverse().sortBy('updated_at') : [],
    [ownerId],
    []
  );

  const reports = useMemo(
    () =>
      rawReports.filter((r) =>
        r.establishment_id
          ? canViewStudentData && allowedEstIds.has(r.establishment_id)
          : r.owner_id === ownerId ||
            (effectiveAuthz.isNationalAdmin &&
              effectiveAuthz.permissions.includes('supervision_nationale'))
      ),
    [rawReports, allowedEstIds, canViewStudentData, ownerId, effectiveAuthz]
  );

  const customReportTemplates = useLiveQuery(
    async () =>
      ownerId
        ? localDb.report_templates
            .where('owner_id')
            .equals(ownerId)
            .and((t) => !t.deleted_at)
            .sortBy('name')
        : [],
    [ownerId],
    []
  );

  const documents = useLiveQuery(
    async () =>
      ownerId
        ? localDb.documents
            .where('owner_id')
            .equals(ownerId)
            .and((d) => !d.deleted_at)
            .reverse()
            .sortBy('updated_at')
        : [],
    [ownerId],
    []
  );

  const documentChunks = useLiveQuery(
    async () =>
      ownerId
        ? localDb.document_chunks.where('owner_id').equals(ownerId).toArray()
        : [],
    [ownerId],
    []
  );

  const syncQueue = useLiveQuery(
    async () =>
      ownerId
        ? localDb.sync_queue
            .where('owner_id')
            .equals(ownerId)
            .reverse()
            .sortBy('created_at')
        : [],
    [ownerId],
    []
  );

  const syncConflicts = useLiveQuery(
    async () =>
      ownerId
        ? localDb.sync_conflicts
            .where('owner_id')
            .equals(ownerId)
            .reverse()
            .sortBy('created_at')
        : [],
    [ownerId],
    []
  );

  const syncHistory = useLiveQuery(
    async () =>
      ownerId
        ? localDb.sync_history
            .where('owner_id')
            .equals(ownerId)
            .reverse()
            .sortBy('started_at')
        : [],
    [ownerId],
    []
  );

  const auditLogs = useLiveQuery(
    async () =>
      ownerId
        ? localDb.audit_logs
            .where('owner_id')
            .equals(ownerId)
            .reverse()
            .sortBy('created_at')
        : [],
    [ownerId],
    []
  );

  const subscription = useLiveQuery(
    async () =>
      ownerId
        ? ((await localDb.subscriptions.where('owner_id').equals(ownerId).first()) ?? null)
        : null,
    [ownerId],
    null
  );

  const payments = useLiveQuery(
    async () =>
      ownerId
        ? localDb.payments
            .where('owner_id')
            .equals(ownerId)
            .reverse()
            .sortBy('created_at')
        : [],
    [ownerId],
    []
  );

  const classCountsByEst = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of classes) {
      map.set(c.establishment_id, (map.get(c.establishment_id) ?? 0) + 1);
    }
    return map;
  }, [classes]);

  const classCountsByYear = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of classes) {
      map.set(c.academic_year_id, (map.get(c.academic_year_id) ?? 0) + 1);
    }
    return map;
  }, [classes]);

  const pendingSyncCount = useMemo(
    () => syncQueue.filter((i) => i.status === 'pending' || i.status === 'failed').length,
    [syncQueue]
  );

  const openConflictsCount = useMemo(
    () => syncConflicts.filter((c) => c.status === 'open').length,
    [syncConflicts]
  );

  const activeYear = academicYears.find((y) => y.is_active) ?? null;

  const handleTriggerSync = useCallback(
    async (trigger: SyncTrigger = 'manual') => {
      if (!profile) return;
      if (trigger === 'manual') setSyncing(true);
      try {
        const result = await runCloudSync(profile.id, {trigger});
        if (result.status === 'skipped_busy') return;
        if (trigger === 'manual') {
          const tone =
            result.status === 'completed'
              ? 'success'
              : result.status === 'partial_error' || result.status === 'conflict'
              ? 'error'
              : 'info';
          showToast(result.message, tone);
        } else if (result.status === 'conflict') {
          showToast(
            `${result.conflicts} conflit(s) multi-appareils détecté(s). Ouvrez Paramètres → Synchronisation pour arbitrer sans perte.`,
            'error'
          );
        } else if (trigger === 'online_resume' && (result.pushed > 0 || result.pulled > 0)) {
          showToast(`Reprise réseau : ${result.message}`, 'success');
        }
      } finally {
        if (trigger === 'manual') setSyncing(false);
      }
    },
    [profile, showToast]
  );

  const handleRunLocalSnapshot = useCallback(async () => {
    if (!profile) return;
    const snap = await saveAutoLocalSnapshot(profile.id);
    setLastSnapshot({...snap, deviceLabel: snap ? 'Cet appareil' : ''});
    const refreshed = await getLastAutoLocalSnapshot(profile.id);
    if (refreshed) setLastSnapshot(refreshed);
    const info = await requestPersistentLocalStorage();
    setStorageInfo(info);
  }, [profile]);

  const handleUpdateAutoSyncPrefs = useCallback((next: AutoSyncPreferences) => {
    setAutoSyncPrefs(next);
    saveAutoSyncPrefs(next);
  }, []);

  const handleRetryQueueItem = useCallback(
    async (queueItemId: string) => {
      if (!profile) return;
      setSyncing(true);
      try {
        const res = await retryFailedQueueItem(profile.id, queueItemId);
        showToast(res.message, res.status === 'completed' ? 'success' : 'error');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Échec de la reprise.', 'error');
      } finally {
        setSyncing(false);
      }
    },
    [profile, showToast]
  );

  const handleResolveConflict = useCallback(
    async (
      conflictId: string,
      choice: Exclude<SyncConflictResolution, 'open'>,
      mergedOverrides?: Record<string, unknown>
    ) => {
      if (!profile) return;
      setSyncing(true);
      try {
        const res = await resolveSyncConflict(profile.id, conflictId, choice, mergedOverrides);
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erreur de résolution du conflit.', 'error');
      } finally {
        setSyncing(false);
      }
    },
    [profile, showToast]
  );

  // Vérification serveur au retour d'une session Wave (?wave_status=success&ref=...)
  useEffect(() => {
    if (!ownerId) return;
    const params = new URLSearchParams(window.location.search);
    const waveReturn = params.get('wave_status');
    const ref = params.get('ref');
    if (!waveReturn) return;

    const cleanUrl = () => {
      const next = new URL(window.location.href);
      next.searchParams.delete('wave_status');
      next.searchParams.delete('ref');
      window.history.replaceState({}, '', `${next.pathname}${next.search}${next.hash}`);
    };

    if (waveReturn === 'error') {
      cleanUrl();
      setSettingsInitialTab('plans');
      setActiveNav('settings');
      showToast('Paiement Wave annulé ou refusé. Aucune licence n’a été modifiée.', 'error');
      return;
    }

    if (waveReturn === 'success' && ref) {
      void (async () => {
        try {
          const pending = await localDb.payments
            .where('owner_id')
            .equals(ownerId)
            .and((p) => p.client_reference === ref)
            .first();
          if (!pending || !pending.provider_checkout_id || pending.plan_code === 'free') {
            showToast('Transaction Wave introuvable localement. Vérifiez votre historique.', 'info');
            return;
          }
          const resp = await fetch('/api/payments/wave/verify-session', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              checkoutId: pending.provider_checkout_id,
              ownerId,
              planCode: pending.plan_code,
              billingCycle: pending.billing_cycle,
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.verified) {
            showToast(
              data.message || data.error || 'Paiement en cours de confirmation côté Wave.',
              'info'
            );
            return;
          }
          const nowIso = new Date().toISOString();
          const verifiedSub: SubscriptionRecord = {
            id: `sub-verified-${ownerId}`,
            owner_id: ownerId,
            plan_code: data.planCode,
            status: 'active',
            license_key: data.licenseKey || generateDeterministicLicenseKey(ownerId, data.planCode),
            price_fcfa: Number(data.amountFcfa ?? getPlanPriceFcfa(data.planCode, data.billingCycle)),
            billing_cycle: data.billingCycle,
            current_period_start: data.periodStart ?? nowIso,
            current_period_end: data.periodEnd ?? null,
            auto_renew: false,
            provider: 'wave',
            provider_reference: data.checkoutId,
            verified_at: data.verifiedAt ?? nowIso,
            created_at: pending.created_at,
            updated_at: nowIso,
          };
          const verifiedTx: PaymentTransaction = {
            ...pending,
            provider_transaction_id: data.transactionId ?? null,
            receipt_number: data.receiptNumber ?? null,
            status: 'succeeded',
            verified_by_server: true,
            paid_at: data.verifiedAt ?? nowIso,
            updated_at: nowIso,
          };
          await recordVerifiedSubscriptionLocal(verifiedSub);
          await upsertPaymentTransactionLocal(verifiedTx);
          showToast('Paiement Wave confirmé côté serveur. Licence activée.', 'success');
        } catch {
          showToast('Impossible de joindre le serveur pour vérifier le paiement Wave.', 'error');
        } finally {
          cleanUrl();
          setSettingsInitialTab('plans');
          setActiveNav('settings');
        }
      })();
    }
  }, [ownerId, showToast]);

  // Initialisation de la licence gratuite par défaut + stockage persistant IndexedDB
  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    void (async () => {
      await ensureSubscriptionExists(ownerId, createDefaultFreeSubscription(ownerId));
      const info = await requestPersistentLocalStorage();
      const existingSnap = await getLastAutoLocalSnapshot(ownerId);
      if (active) {
        setStorageInfo(info);
        setLastSnapshot(existingSnap);
      }
      if (autoSyncPrefs.autoSnapshotEnabled) {
        await saveAutoLocalSnapshot(ownerId);
        const fresh = await getLastAutoLocalSnapshot(ownerId);
        if (active && fresh) setLastSnapshot(fresh);
      }
    })();
    return () => {
      active = false;
    };
  }, [ownerId, autoSyncPrefs.autoSnapshotEnabled]);

  // Instantané local automatique périodique (toutes les 5 minutes)
  useEffect(() => {
    if (!ownerId || !autoSyncPrefs.autoSnapshotEnabled) return;
    const id = window.setInterval(() => {
      void (async () => {
        await saveAutoLocalSnapshot(ownerId);
        const fresh = await getLastAutoLocalSnapshot(ownerId);
        if (fresh) setLastSnapshot(fresh);
      })();
    }, 300_000);
    return () => window.clearInterval(id);
  }, [ownerId, autoSyncPrefs.autoSnapshotEnabled]);

  // Synchronisation automatique : démarrage, reprise réseau, retour au premier plan & intervalle
  useEffect(() => {
    if (!ownerId || !autoSyncPrefs.enabled || !isAnyCloudConfigured()) return;

    const runAutoIfEligible = (trigger: SyncTrigger) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (authMode === 'local' && !isSupabaseConfigured) return;
      void handleTriggerSync(trigger);
    };

    const startupTimer = window.setTimeout(() => runAutoIfEligible('auto'), 1800);

    const handleOnline = () => runAutoIfEligible('online_resume');
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runAutoIfEligible('auto');
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalMs = Math.max(15, autoSyncPrefs.intervalSeconds) * 1000;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        runAutoIfEligible('auto');
      }
    }, intervalMs);

    return () => {
      window.clearTimeout(startupTimer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [ownerId, authMode, autoSyncPrefs.enabled, autoSyncPrefs.intervalSeconds, handleTriggerSync]);

  // Push automatique temporisé (2,5s) dès qu'une nouvelle saisie locale apparaît en ligne
  useEffect(() => {
    const prev = prevPendingCountRef.current;
    prevPendingCountRef.current = pendingSyncCount;
    if (!ownerId || !autoSyncPrefs.enabled || !isAnyCloudConfigured() || !isOnline) return;
    if (authMode === 'local' && !isSupabaseConfigured) return;
    if (pendingSyncCount > prev) {
      const timer = window.setTimeout(() => {
        void handleTriggerSync('auto');
      }, 2500);
      return () => window.clearTimeout(timer);
    }
  }, [pendingSyncCount, ownerId, authMode, autoSyncPrefs.enabled, isOnline, handleTriggerSync]);

  const handleLockConfidential = () => {
    setConfidentialKey(null);
    showToast('Accès confidentiel verrouillé.', 'info');
  };

  const handleLogout = async () => {
    setConfidentialKey(null);
    if (authMode === 'firebase' && isFirebaseConfigured) {
      await signOut(auth);
    }
    if (authMode === 'supabase' && supabaseClient) {
      await supabaseClient.auth.signOut();
    }
    await localDb.app_meta.delete('active_local_session_owner');
    setProfile(null);
    setActiveNav('dashboard');
    setMobileDrawerOpen(false);
  };

  const navigate = (section: NavSection) => {
    setActiveNav(section);
    setMobileDrawerOpen(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const visibleNavItems = useMemo(() => {
    if (!effectiveAuthz.isNationalAdmin) return NAV_ITEMS;
    const adminItem: (typeof NAV_ITEMS)[number] = {
      id: 'admin',
      label: 'Supervision Admin',
      shortLabel: 'Admin',
      icon: ShieldCheck,
    };
    const idx = NAV_ITEMS.findIndex((i) => i.id === 'modules');
    if (idx === -1) return [...NAV_ITEMS, adminItem];
    return [...NAV_ITEMS.slice(0, idx), adminItem, ...NAV_ITEMS.slice(idx)];
  }, [effectiveAuthz.isNationalAdmin]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB]">
        <div className="text-center">
          <p className="font-display text-lg font-semibold text-[#0B1F3A]">IO EXPERT</p>
          <p className="mt-1 text-sm text-[#526580]">Ouverture du coffre local IndexedDB...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <AuthScreen
        onAuthenticated={(p, mode) => {
          setProfile(p);
          setAuthMode(mode);
          setFirebaseEmailVerified(mode === 'firebase' ? Boolean(auth.currentUser?.emailVerified) : true);
          if (mode !== 'local' && (typeof navigator === 'undefined' || navigator.onLine)) {
            void runCloudSync(p.id, {trigger: 'auto'}).catch(() => undefined);
          }
        }}
      />
    );
  }

  const currentNavItem = visibleNavItems.find((i) => i.id === activeNav) ?? visibleNavItems[0];
  const cloudModeLabel =
    authMode === 'firebase'
      ? 'Compte cloud Firebase'
      : authMode === 'supabase'
      ? 'Compte cloud Supabase'
      : 'Coffre local IndexedDB';
  const roleBadgeLabel = effectiveAuthz.isNationalAdmin
    ? 'Administrateur National'
    : establishments[0]
    ? establishments[0].name
    : authMode === 'local'
    ? 'Inspecteur · Coffre local'
    : 'Inspecteur · Non rattaché';

  const mobileTabIds: NavSection[] = effectiveAuthz.isNationalAdmin
    ? ['dashboard', 'admin', 'students', 'orientation', 'settings']
    : ['dashboard', 'students', 'orientation', 'interviews', 'settings'];
  const mobileTabs = mobileTabIds
    .map((id) => visibleNavItems.find((i) => i.id === id))
    .filter((item): item is (typeof NAV_ITEMS)[number] => Boolean(item));

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#0F1E33]">
      {/* Menu latéral fixe Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col bg-[#0B1F3A] text-white lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10">
            <IoExpertLogo className="h-6 w-6" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            IO EXPERT
          </span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navigation principale">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-white/10 p-4">
          <PWAInstallButton variant="sidebar" />

          <div className="rounded-md bg-white/5 px-3 py-2.5 text-xs">
            <p className="font-medium text-white/95">{roleBadgeLabel}</p>
            <p className="mt-0.5 text-white/75">{cloudModeLabel}</p>
            <p className="mt-0.5 text-white/65 tabular-nums">
              {!isOnline
                ? 'Hors ligne · saisie sauvegardée'
                : pendingSyncCount > 0
                ? `${pendingSyncCount} modif. en attente`
                : 'À jour localement'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-white/15 px-3 py-2 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Se déconnecter
          </button>
        </div>
      </aside>

      {/* En-tête mobile compact */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#DCE3EE] bg-white px-4 lg:ml-[260px] lg:h-16 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="rounded-md p-2 text-[#0B1F3A] hover:bg-[#EFF3F8] lg:hidden"
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <p className="truncate text-sm text-[#526580]">
            <span className="font-semibold text-[#0B1F3A]">IO EXPERT</span>
            <span className="mx-2 text-[#CBD5E1]">/</span>
            <span>{currentNavItem.label}</span>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!isOnline && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
              <WifiOff className="h-3.5 w-3.5" />
              Hors ligne
            </span>
          )}
          <span className="hidden md:inline text-xs text-[#64748B] font-mono tabular-nums">
            {activeYear ? activeYear.label : 'Année non définie'}
          </span>
          {openConflictsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSettingsInitialTab('sync');
                navigate('settings');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-xs font-medium text-[#92400E] hover:bg-[#FEF3C7] whitespace-nowrap"
              title="Conflits multi-appareils à résoudre"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline tabular-nums">{openConflictsCount} conflit(s)</span>
              <span className="sm:hidden tabular-nums">{openConflictsCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleTriggerSync('manual')}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sync ({pendingSyncCount})</span>
            <span className="sm:hidden tabular-nums">{pendingSyncCount}</span>
          </button>
        </div>
      </header>

      {/* Drawer Mobile */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#071529]/55" onClick={() => setMobileDrawerOpen(false)} />
          <div className="relative flex h-full w-72 max-w-[82vw] flex-col bg-[#0B1F3A] text-white">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10">
                  <IoExpertLogo className="h-5 w-5" />
                </div>
                <span className="font-display text-lg font-bold">IO EXPERT</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="rounded p-1 text-white/80 hover:bg-white/10"
                aria-label="Fermer le menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-[#1D4ED8] text-white' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="space-y-2 border-t border-white/10 p-4">
              <p className="text-[11px] font-medium text-white/80">{roleBadgeLabel}</p>
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-white/20 px-3 py-2 text-xs font-medium text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Se déconnecter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contenu principal */}
      <main className="px-4 py-6 pb-24 sm:px-6 lg:ml-[260px] lg:px-8 lg:py-8 lg:pb-10">
        <div className="mx-auto max-w-6xl">
          {!isOnline && (
            <div className="mb-5 flex items-center gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-sm text-[#92400E]">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Mode hors ligne actif — toutes vos saisies sont sauvegardées localement dans IndexedDB.
              </span>
            </div>
          )}

          {authMode === 'firebase' && auth.currentUser && !firebaseEmailVerified && (
            <div className="mb-5 flex flex-col gap-3 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-sm text-[#1E3A8A] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Confirmez votre adresse e-mail (<span className="font-mono font-medium">{profile.email}</span>) via le lien envoyé dans votre boîte de réception pour activer la synchronisation automatique avec la base centrale.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={resendingVerify}
                  onClick={() => {
                    if (!auth.currentUser) return;
                    setResendingVerify(true);
                    void sendEmailVerification(auth.currentUser)
                      .then(() =>
                        showToast(`Lien de confirmation renvoyé à ${profile.email}.`, 'success')
                      )
                      .catch((err) =>
                        showToast(
                          err instanceof Error ? err.message : 'Envoi impossible pour le moment.',
                          'error'
                        )
                      )
                      .finally(() => setResendingVerify(false));
                  }}
                  className="rounded-md border border-[#93C5FD] bg-white px-3 py-1 text-xs font-medium text-[#1E3A8A] hover:bg-[#DBEAFE] disabled:opacity-60"
                >
                  {resendingVerify ? 'Envoi...' : 'Renvoyer le lien'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!auth.currentUser) return;
                    void auth.currentUser.reload().then(() => {
                      const verified = Boolean(auth.currentUser?.emailVerified);
                      setFirebaseEmailVerified(verified);
                      if (verified) {
                        showToast('Adresse e-mail confirmée. Synchronisation lancée.', 'success');
                        void handleTriggerSync('manual');
                      } else {
                        showToast(
                          'Adresse non encore confirmée. Cliquez sur le lien reçu par e-mail.',
                          'info'
                        );
                      }
                    });
                  }}
                  className="rounded-md bg-[#1D4ED8] px-3 py-1 text-xs font-medium text-white hover:bg-[#1E40AF]"
                >
                  J’ai confirmé
                </button>
              </div>
            </div>
          )}

          {effectiveAuthz.isCloudRestrictedUnassigned && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Compte en attente de rattachement à son établissement unique. Contactez l’Administrateur autorisé pour lier cet e-mail à son établissement, puis lancez une synchronisation.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleTriggerSync('manual')}
                disabled={syncing}
                className="shrink-0 rounded-md border border-[#F59E0B] bg-white px-3 py-1 text-xs font-medium text-[#92400E] hover:bg-[#FEF3C7]"
              >
                Actualiser
              </button>
            </div>
          )}

          {!effectiveAuthz.isActive && (
            <div className="mb-5 flex items-center gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Votre accès est actuellement suspendu par l’Administrateur National.
              </span>
            </div>
          )}

          {activeNav === 'dashboard' && (
            <DashboardView
              profile={profile}
              academicYears={academicYears}
              establishments={establishments}
              classes={classes}
              students={students}
              interviews={interviews}
              followups={followups}
              orientationChoices={orientationChoices}
              orientationDecisions={orientationDecisions}
              reorientations={reorientations}
              occupationsCount={occupations.length}
              trainingProgramsCount={trainingPrograms.length}
              activities={activities}
              reportsCount={reports.length}
              documentsCount={documents.length}
              chunksCount={documentChunks.length}
              pendingSyncCount={pendingSyncCount}
              auditLogs={auditLogs}
              serviceHealth={serviceHealth}
              onNavigate={navigate}
              onTriggerSync={() => void handleTriggerSync()}
              syncing={syncing}
            />
          )}

          {activeNav === 'establishments' && (
            <EstablishmentsView
              ownerId={profile.id}
              establishments={establishments}
              classCountsByEst={classCountsByEst}
              canManageEstablishments={effectiveAuthz.canManageEstablishments}
              onToast={showToast}
            />
          )}

          {activeNav === 'academic-years' && (
            <AcademicYearsView
              ownerId={profile.id}
              academicYears={academicYears}
              classCountsByYear={classCountsByYear}
              onToast={showToast}
            />
          )}

          {activeNav === 'classes' && (
            <ClassesView
              ownerId={profile.id}
              classes={classes}
              establishments={establishments}
              academicYears={academicYears}
              onToast={showToast}
            />
          )}

          {activeNav === 'students' && (
            <StudentsView
              ownerId={profile.id}
              students={students}
              establishments={establishments}
              academicYears={academicYears}
              classes={classes}
              interviews={interviews}
              confidentialKey={confidentialKey}
              onRequestUnlock={() => setConfidentialModalOpen(true)}
              onNewInterviewForStudent={(st) => {
                setPrefillInterviewStudent(st);
                navigate('interviews');
              }}
              onOpenOrientation={() => navigate('orientation')}
              onToast={showToast}
            />
          )}

          {activeNav === 'interviews' && (
            <InterviewsView
              ownerId={profile.id}
              interviews={interviews}
              followups={followups}
              establishments={establishments}
              academicYears={academicYears}
              classes={classes}
              students={students}
              confidentialKey={confidentialKey}
              documentChunks={documentChunks}
              geminiConfigured={serviceHealth.geminiConfigured}
              prefillStudent={prefillInterviewStudent}
              onClearPrefillStudent={() => setPrefillInterviewStudent(null)}
              onRequestUnlock={() => setConfidentialModalOpen(true)}
              onLockConfidential={handleLockConfidential}
              onToast={showToast}
            />
          )}

          {activeNav === 'orientation' && (
            <OrientationView
              ownerId={profile.id}
              academicYears={academicYears}
              establishments={establishments}
              classes={classes}
              students={students}
              schoolResults={schoolResults}
              choices={orientationChoices}
              decisions={orientationDecisions}
              assignments={assignments}
              reorientations={reorientations}
              onToast={showToast}
            />
          )}

          {activeNav === 'careers' && (
            <CareersView
              ownerId={profile.id}
              occupations={occupations}
              trainingPrograms={trainingPrograms}
              onToast={showToast}
            />
          )}

          {activeNav === 'activities' && (
            <ActivitiesView
              ownerId={profile.id}
              academicYears={academicYears}
              establishments={establishments}
              activities={activities}
              onOpenReports={() => navigate('reports')}
              onToast={showToast}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsView
              ownerId={profile.id}
              profile={profile}
              academicYears={academicYears}
              establishments={establishments}
              classes={classes}
              students={students}
              schoolResults={schoolResults}
              interviews={interviews}
              followups={followups}
              choices={orientationChoices}
              decisions={orientationDecisions}
              assignments={assignments}
              reorientations={reorientations}
              occupations={occupations}
              trainingPrograms={trainingPrograms}
              activities={activities}
              reports={reports}
              customTemplates={customReportTemplates}
              documentChunks={documentChunks}
              geminiConfigured={serviceHealth.geminiConfigured}
              onToast={showToast}
            />
          )}

          {activeNav === 'assistant' && (
            <AssistantView
              ownerId={profile.id}
              profile={profile}
              academicYears={academicYears}
              establishments={establishments}
              classes={classes}
              students={students}
              schoolResults={schoolResults}
              interviews={interviews}
              followups={followups}
              choices={orientationChoices}
              decisions={orientationDecisions}
              assignments={assignments}
              reorientations={reorientations}
              occupations={occupations}
              trainingPrograms={trainingPrograms}
              activities={activities}
              documents={documents}
              documentChunks={documentChunks}
              geminiConfigured={serviceHealth.geminiConfigured}
              onToast={showToast}
            />
          )}

          {activeNav === 'admin' && effectiveAuthz.isNationalAdmin && (
            <NationalAdminView
              ownerId={profile.id}
              currentEmail={profile.email}
              effectiveAuthz={effectiveAuthz}
              userAuthorizations={userAuthorizations}
              allProfiles={allProfiles}
              establishments={establishments}
              classes={classes}
              students={students}
              interviews={interviews}
              orientationChoices={orientationChoices}
              orientationDecisions={orientationDecisions}
              reorientations={reorientations}
              onToast={showToast}
            />
          )}

          {activeNav === 'modules' && <ModulesOverviewView />}

          {activeNav === 'profile' && (
            <ProfileView
              profile={profile}
              effectiveAuthz={effectiveAuthz}
              assignedEstablishments={establishments}
              onProfileUpdated={setProfile}
              onToast={showToast}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsView
              ownerId={profile.id}
              syncQueue={syncQueue}
              syncConflicts={syncConflicts}
              syncHistory={syncHistory}
              auditLogs={auditLogs}
              subscription={subscription}
              payments={payments}
              waveStatus={waveStatus}
              serviceHealth={serviceHealth}
              syncing={syncing}
              autoSyncPrefs={autoSyncPrefs}
              onUpdateAutoSyncPrefs={handleUpdateAutoSyncPrefs}
              lastSnapshot={lastSnapshot}
              storageInfo={storageInfo}
              onRunSnapshot={async () => {
                await handleRunLocalSnapshot();
                showToast('Instantané local sauvegardé dans IndexedDB.', 'success');
              }}
              onRetryQueueItem={(id) => void handleRetryQueueItem(id)}
              onResolveConflict={(id, choice, merged) =>
                void handleResolveConflict(id, choice, merged)
              }
              initialTab={settingsInitialTab}
              onClearInitialTab={() => setSettingsInitialTab(undefined)}
              onTriggerSync={() => void handleTriggerSync('manual')}
              onRefreshHealth={() => void fetchHealth()}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {/* Navigation basse smartphone */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[#DCE3EE] bg-white lg:hidden"
        aria-label="Navigation mobile"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#1D4ED8]' : 'text-[#526580]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[68px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Coffre de déchiffrement confidentiel (en mémoire uniquement) */}
      <ConfidentialGateModal
        open={confidentialModalOpen}
        ownerId={profile.id}
        onUnlocked={(key) => {
          setConfidentialKey(key);
          setConfidentialModalOpen(false);
          showToast('Accès confidentiel déverrouillé pour cette session.', 'success');
        }}
        onCancel={() => setConfidentialModalOpen(false)}
      />

      {/* Notification temporaire */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 right-4 z-50 max-w-sm rounded-md border px-4 py-3 text-sm lg:bottom-6 ${
            toast.tone === 'success'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
              : toast.tone === 'error'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-70 hover:opacity-100"
              aria-label="Fermer la notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

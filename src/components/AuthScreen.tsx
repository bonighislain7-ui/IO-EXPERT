import {useEffect, useState, type FormEvent} from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import {AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Users} from 'lucide-react';
import {CI_DRENA_LIST} from '../lib/ciReferentials';
import {hashPassword, verifyPassword} from '../lib/crypto';
import {auth, googleProvider, isFirebaseConfigured} from '../lib/firebase';
import {pullFromFirestore} from '../lib/firebaseSync';
import {isSupabaseConfigured, supabaseClient} from '../lib/supabase';
import {ensureProfileExists, localDb} from '../db/localDb';
import {IoExpertLogo} from './IoExpertLogo';
import type {AuthMode, InspectorProfile} from '../types/domain';

interface AuthScreenProps {
  onAuthenticated: (profile: InspectorProfile, mode: AuthMode) => void;
}

interface RememberedAccount {
  email: string;
  label: string;
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as {code?: string}).code)
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà pour cette adresse e-mail. Connectez-vous ou utilisez une autre adresse e-mail pour un autre établissement.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresse e-mail ou mot de passe incorrect.';
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 8 caractères.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives de connexion. Patientez quelques instants avant de réessayer.';
    case 'auth/operation-not-allowed':
      return 'La méthode de connexion par e-mail/mot de passe doit être activée dans la console Firebase (Authentication → Sign-in method → Adresse e-mail/Mot de passe).';
    case 'auth/network-request-failed':
      return 'Connexion Internet requise pour authentifier ce compte auprès de la base centrale.';
    default:
      return err instanceof Error ? err.message : 'Échec de l’authentification Firebase.';
  }
}

export function AuthScreen({onAuthenticated}: AuthScreenProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [resetMode, setResetMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [drena, setDrena] = useState('DRENA Abidjan 1');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccount[]>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const profiles = await localDb.profiles.toArray();
        const seen = new Set<string>();
        const list: RememberedAccount[] = [];
        for (const p of profiles) {
          const em = (p.email ?? '').trim().toLowerCase();
          if (!em || seen.has(em)) continue;
          seen.add(em);
          const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
          list.push({email: em, label: fullName || em});
        }
        if (active) setRememberedAccounts(list.slice(0, 6));
      } catch {
        // Ignore les erreurs d'accès initial IndexedDB
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError('Firebase n’est pas configuré pour cet environnement.');
      return;
    }
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      const parts = (user.displayName ?? '').trim().split(/\s+/);
      const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '';
      const last = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
      const profile = await ensureProfileExists(user.uid, user.email ?? '', {
        first_name: first,
        last_name: last,
        avatar_url: user.photoURL ?? '',
      });
      try {
        await pullFromFirestore(user.uid);
      } catch {
        // Premier usage hors ligne ou base vide : conserver le profil local
      }
      onAuthenticated(profile, 'firebase');
    } catch (err) {
      setError(
        err instanceof Error
          ? `Connexion Google impossible : ${err.message}`
          : 'Échec de la connexion Google (Firebase).'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Veuillez saisir une adresse e-mail professionnelle valide.');
      return;
    }

    if (resetMode) {
      setLoading(true);
      try {
        if (isSupabaseConfigured && supabaseClient) {
          const {error: resetErr} = await supabaseClient.auth.resetPasswordForEmail(normalizedEmail, {
            redirectTo: window.location.origin,
          });
          if (resetErr) throw resetErr;
          setNotice('Un lien de réinitialisation a été envoyé à votre adresse e-mail.');
        } else if (isFirebaseConfigured) {
          await sendPasswordResetEmail(auth, normalizedEmail);
          setNotice(
            `Un lien de réinitialisation du mot de passe a été envoyé à ${normalizedEmail}.`
          );
        } else {
          setNotice(
            'En mode coffre local hors ligne, aucun e-mail de réinitialisation ne peut être envoyé.'
          );
        }
      } catch (err) {
        setError(
          isFirebaseConfigured && !isSupabaseConfigured
            ? formatFirebaseAuthError(err)
            : err instanceof Error
            ? err.message
            : 'Échec de l’envoi du lien.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }

    setLoading(true);
    try {
      // Parcours 1 : Supabase Auth si configuré
      if (isSupabaseConfigured && supabaseClient) {
        if (tab === 'register') {
          if (!firstName.trim() || !lastName.trim()) {
            setError('Veuillez renseigner vos nom et prénoms.');
            return;
          }
          const {data, error: authErr} = await supabaseClient.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: {first_name: firstName.trim(), last_name: lastName.trim(), drena},
            },
          });
          if (authErr) throw authErr;
          if (!data.user) {
            setNotice('Compte créé. Vérifiez votre boîte e-mail pour confirmer votre adresse.');
            return;
          }
          const profile = await ensureProfileExists(data.user.id, normalizedEmail, {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            drena,
          });
          if (data.session) {
            onAuthenticated(profile, 'supabase');
          } else {
            setNotice('Compte créé. Confirmez votre adresse e-mail avant de vous connecter.');
          }
          return;
        } else {
          const {data, error: authErr} = await supabaseClient.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });
          if (authErr) throw authErr;
          if (!data.user) throw new Error('Authentification cloud échouée.');
          const profile = await ensureProfileExists(data.user.id, normalizedEmail);
          onAuthenticated(profile, 'supabase');
          return;
        }
      }

      // Parcours 2 : Firebase Auth (E-mail + Mot de passe dédiés par établissement)
      if (isFirebaseConfigured) {
        if (tab === 'register') {
          if (!firstName.trim() || !lastName.trim()) {
            setError('Veuillez renseigner vos nom et prénoms.');
            return;
          }
          const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
          await updateFirebaseProfile(cred.user, {
            displayName: `${firstName.trim()} ${lastName.trim()}`,
          }).catch(() => undefined);
          await sendEmailVerification(cred.user).catch(() => undefined);
          const profile = await ensureProfileExists(cred.user.uid, normalizedEmail, {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            drena,
          });
          onAuthenticated(profile, 'firebase');
          return;
        } else {
          try {
            const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
            const profile = await ensureProfileExists(
              cred.user.uid,
              cred.user.email ?? normalizedEmail
            );
            try {
              await pullFromFirestore(cred.user.uid);
            } catch {
              // Tolérer une connexion initiale avec base vide ou réseau instable
            }
            onAuthenticated(profile, 'firebase');
            return;
          } catch (fbErr) {
            // Si hors ligne, autoriser le déverrouillage d'un coffre local existant pour cet e-mail
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              const localRec = await localDb.local_auth
                .where('email')
                .equals(normalizedEmail)
                .first();
              if (localRec) {
                const valid = await verifyPassword(
                  password,
                  localRec.password_hash,
                  localRec.password_salt,
                  localRec.iterations
                );
                if (valid) {
                  const profile = await ensureProfileExists(localRec.id, localRec.email);
                  await localDb.app_meta.put({
                    key: 'active_local_session_owner',
                    value: localRec.id,
                  });
                  onAuthenticated(profile, 'local');
                  return;
                }
              }
            }
            throw fbErr;
          }
        }
      }

      // Parcours 3 : Authentification locale sécurisée (IndexedDB + PBKDF2 SHA-256)
      if (tab === 'register') {
        if (!firstName.trim() || !lastName.trim()) {
          setError('Veuillez renseigner vos nom et prénoms.');
          return;
        }
        const existing = await localDb.local_auth.where('email').equals(normalizedEmail).first();
        if (existing) {
          setError('Un espace local existe déjà pour cette adresse e-mail. Connectez-vous.');
          setTab('login');
          return;
        }
        const ownerId = `local-${crypto.randomUUID()}`;
        const {hash, salt, iterations} = await hashPassword(password);
        const now = new Date().toISOString();
        await localDb.local_auth.put({
          id: ownerId,
          email: normalizedEmail,
          password_hash: hash,
          password_salt: salt,
          iterations,
          created_at: now,
          updated_at: now,
        });
        const profile = await ensureProfileExists(ownerId, normalizedEmail, {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          drena,
        });
        await localDb.app_meta.put({key: 'active_local_session_owner', value: ownerId});
        onAuthenticated(profile, 'local');
      } else {
        const record = await localDb.local_auth.where('email').equals(normalizedEmail).first();
        if (!record) {
          setError(
            'Aucun espace local trouvé pour cette adresse e-mail. Créez d’abord votre profil Inspecteur.'
          );
          return;
        }
        const valid = await verifyPassword(
          password,
          record.password_hash,
          record.password_salt,
          record.iterations
        );
        if (!valid) {
          setError('Mot de passe incorrect.');
          return;
        }
        const profile = await ensureProfileExists(record.id, record.email);
        await localDb.app_meta.put({key: 'active_local_session_owner', value: record.id});
        onAuthenticated(profile, 'local');
      }
    } catch (err) {
      setError(
        isFirebaseConfigured && !isSupabaseConfigured
          ? formatFirebaseAuthError(err)
          : err instanceof Error
          ? err.message
          : 'Une erreur est survenue.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] grid grid-cols-1 lg:grid-cols-12">
      {/* Panneau éditorial institutionnel (desktop) */}
      <aside className="relative hidden lg:flex lg:col-span-6 flex-col justify-between bg-[#0B1F3A] p-10 text-white overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-[#0B1F3A] via-[#0B1F3A] to-[#1E3A8A]" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 border border-white/20">
            <IoExpertLogo className="h-7 w-7" />
          </div>
          <div>
            <span className="font-display text-xl font-bold tracking-tight text-white block leading-none">
              IO EXPERT
            </span>
            <span className="text-[11px] text-[#93C5FD]">
              Orienter aujourd’hui, réussir demain
            </span>
          </div>
        </div>

        <div className="relative z-10 space-y-6 my-8">
          <div className="overflow-hidden rounded-lg border border-white/20 bg-white">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_19.21.17_36d615dd.jpeg"
              alt="Présentation officielle IO EXPERT — Espace professionnel de l’Inspecteur d’Orientation"
              className="w-full h-auto object-cover"
            />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-white">
              L’outil professionnel des Inspecteurs d’Orientation de Côte d’Ivoire
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-white/80">
              1 compte = 1 établissement · Données séparées et synchronisées automatiquement entre ordinateur et Android, avec rédaction de rapports Word/PDF et assistance documentaire.
            </p>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-6 border-t border-white/15 pt-5 text-xs text-white/75">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#93C5FD]" />
            <span>1 compte = 1 établissement</span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#93C5FD]" />
            <span>Isolation stricte des données</span>
          </div>
        </div>
      </aside>

      {/* Formulaire d'authentification */}
      <main className="lg:col-span-6 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#0B1F3A]">
              <IoExpertLogo className="h-6 w-6" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-[#0B1F3A]">
              IO EXPERT
            </span>
          </div>

          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            {tab === 'login' ? 'Connexion à un établissement' : 'Créer un compte Inspecteur'}
          </h2>
          <p className="mt-2 text-sm text-[#526580]">
            {isFirebaseConfigured
              ? 'Chaque établissement dispose de son compte dédié (e-mail distinct et mot de passe propre), synchronisé automatiquement avec la base centrale.'
              : isSupabaseConfigured
              ? 'Authentification cloud Supabase active (1 compte = 1 établissement).'
              : 'Mode coffre local chiffré (PBKDF2 / IndexedDB) avec isolation par compte.'}
          </p>

          <div className="mt-4 rounded-md border border-[#DCE3EE] bg-white px-3.5 py-2.5 text-xs text-[#42556E]">
            <p className="font-semibold text-[#0B1F3A]">Règle : 1 compte = 1 établissement</p>
            <p className="mt-0.5 leading-relaxed">
              Si vous suivez deux établissements, utilisez une adresse e-mail différente et un mot de passe propre pour chacun (ex.{' '}
              <span className="font-mono text-[#0B1F3A]">inspecteur.etab1@...</span> et{' '}
              <span className="font-mono text-[#0B1F3A]">inspecteur.etab2@...</span>).
            </p>
          </div>

          {rememberedAccounts.length > 0 && tab === 'login' && !resetMode && (
            <div className="mt-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#526580]">
                <Users className="h-3.5 w-3.5" />
                Comptes déjà utilisés sur cet appareil :
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {rememberedAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('');
                      setError(null);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      email.trim().toLowerCase() === acc.email
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] font-medium text-[#1E3A8A]'
                        : 'border-[#DCE3EE] bg-white text-[#42556E] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {acc.email}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 flex rounded-md bg-[#E8EEF6] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setResetMode(false);
                setError(null);
                setNotice(null);
              }}
              className={`flex-1 rounded px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-[#0B1F3A] border border-[#DCE3EE]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setResetMode(false);
                setError(null);
                setNotice(null);
              }}
              className={`flex-1 rounded px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white text-[#0B1F3A] border border-[#DCE3EE]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              Nouveau compte
            </button>
          </div>

          {error && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mt-4 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-sm text-[#1E3A8A]">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {tab === 'register' && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="auth-last-name" className="block text-sm font-medium text-[#0B1F3A]">
                      Nom
                    </label>
                    <input
                      id="auth-last-name"
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Ex. Kouassi"
                      className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-first-name" className="block text-sm font-medium text-[#0B1F3A]">
                      Prénoms
                    </label>
                    <input
                      id="auth-first-name"
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ex. Yao Jean"
                      className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-drena" className="block text-sm font-medium text-[#0B1F3A]">
                    DRENA de rattachement
                  </label>
                  <select
                    id="auth-drena"
                    value={drena}
                    onChange={(e) => setDrena(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                  >
                    {CI_DRENA_LIST.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-[#0B1F3A]">
                Adresse e-mail du compte
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="inspecteur.etab1@gmail.com"
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
              />
            </div>

            {!resetMode && (
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium text-[#0B1F3A]">
                    Mot de passe propre au compte
                  </label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 caractères"
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#526580] hover:text-[#0B1F3A]"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#0B1F3A] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#112C52] disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Vérification...'
                  : resetMode
                  ? 'Envoyer le lien de réinitialisation'
                  : tab === 'login'
                  ? 'Se connecter par e-mail'
                  : 'Créer ce compte'}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>

            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setError(null);
                  setNotice(null);
                }}
                className="w-full text-center text-xs font-medium text-[#526580] hover:text-[#0B1F3A]"
              >
                Retour à la connexion
              </button>
            )}
          </form>

          {isFirebaseConfigured && (
            <div className="mt-5">
              <div className="mb-4 flex items-center gap-3 text-xs text-[#64748B]">
                <span className="h-px flex-1 bg-[#DCE3EE]" />
                <span>ou avec un compte Google</span>
                <span className="h-px flex-1 bg-[#DCE3EE]" />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={googleLoading || loading}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-medium text-[#0B1F3A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>
                  {googleLoading ? 'Connexion Google...' : 'Continuer avec Google (Cloud Firebase)'}
                </span>
              </button>
            </div>
          )}

          <p className="mt-6 text-xs leading-relaxed text-[#64748B]">
            Fuseau horaire : Africa/Abidjan · Devise : FCFA. Chaque compte reste cloisonné à son établissement rattaché et synchronise automatiquement ses données vers la base centrale dès que la connexion Internet est disponible.
          </p>
        </div>
      </main>
    </div>
  );
}

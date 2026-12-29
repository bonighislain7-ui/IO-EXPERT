import {useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {EmailAuthProvider, reauthenticateWithCredential, updatePassword} from 'firebase/auth';
import {Camera, KeyRound, RotateCcw, Save} from 'lucide-react';
import {appendAuditLog, localDb, updateProfile} from '../../db/localDb';
import {CI_DRENA_LIST} from '../../lib/ciReferentials';
import {hashPassword, verifyPassword} from '../../lib/crypto';
import {auth, isFirebaseConfigured} from '../../lib/firebase';
import {formatDateTimeFr, syncStatusLabel} from '../../lib/format';
import {isSupabaseConfigured, supabaseClient} from '../../lib/supabase';
import {ADMIN_PERMISSION_META, type EffectiveAuthorization} from '../../lib/rbac';
import type {Establishment, InspectorProfile} from '../../types/domain';

interface ProfileViewProps {
  profile: InspectorProfile;
  effectiveAuthz?: EffectiveAuthorization;
  assignedEstablishments?: Establishment[];
  onProfileUpdated: (profile: InspectorProfile) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const DEFAULT_AVATAR = '/src/assets/images/inspector_avatar_ci_1798493829332.jpg';

async function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture de l’image impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Traitement d’image indisponible.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileView({
  profile,
  effectiveAuthz,
  assignedEstablishments = [],
  onProfileUpdated,
  onToast,
}: ProfileViewProps) {
  const [firstName, setFirstName] = useState(profile.first_name);
  const [lastName, setLastName] = useState(profile.last_name);
  const [matricule, setMatricule] = useState(profile.matricule);
  const [phone, setPhone] = useState(profile.phone);
  const [title, setTitle] = useState(profile.title);
  const [drena, setDrena] = useState(profile.drena || 'DRENA Abidjan 1');
  const [cioAntenna, setCioAntenna] = useState(profile.cio_antenna);
  const [notes, setNotes] = useState(profile.professional_notes);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPwd, setUpdatingPwd] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateProfile(profile.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        matricule: matricule.trim(),
        phone: phone.trim(),
        title: title.trim() || "Inspecteur d'Orientation",
        drena,
        cio_antenna: cioAntenna.trim(),
        professional_notes: notes,
        onboarding_completed: true,
      });
      onProfileUpdated(updated);
      onToast('Profil Inspecteur enregistré localement.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      onToast('Formats autorisés : JPEG, PNG ou WebP.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onToast('La taille de l’image ne doit pas dépasser 5 Mo.', 'error');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      const updated = await updateProfile(profile.id, {avatar_url: dataUrl});
      onProfileUpdated(updated);
      onToast('Photo de profil mise à jour.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Impossible de mettre à jour la photo.', 'error');
    }
  };

  const handleResetAvatar = async () => {
    try {
      const updated = await updateProfile(profile.id, {avatar_url: ''});
      onProfileUpdated(updated);
      onToast('Portrait par défaut restauré.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur lors de la réinitialisation.', 'error');
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onToast('Le nouveau mot de passe doit contenir au moins 8 caractères.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast('La confirmation ne correspond pas au nouveau mot de passe.', 'error');
      return;
    }
    setUpdatingPwd(true);
    try {
      if (isSupabaseConfigured && supabaseClient) {
        const {data} = await supabaseClient.auth.getSession();
        if (data?.session) {
          const {error} = await supabaseClient.auth.updateUser({password: newPassword});
          if (error) throw error;
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
          onToast('Mot de passe du compte Supabase mis à jour.', 'success');
          return;
        }
      }

      if (isFirebaseConfigured && auth.currentUser) {
        const fbUser = auth.currentUser;
        const hasPasswordProvider = fbUser.providerData.some(
          (p) => p.providerId === 'password'
        );
        if (!hasPasswordProvider) {
          throw new Error(
            'Ce compte est connecté via Google. Le mot de passe se gère directement depuis votre compte Google.'
          );
        }
        const credential = EmailAuthProvider.credential(
          fbUser.email || profile.email,
          currentPassword
        );
        await reauthenticateWithCredential(fbUser, credential);
        await updatePassword(fbUser, newPassword);
        await appendAuditLog(
          profile.id,
          'UPDATE',
          'firebase_auth',
          profile.id,
          'Modification du mot de passe du compte Firebase'
        );
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        onToast('Mot de passe du compte mis à jour.', 'success');
        return;
      }

      const authRec = await localDb.local_auth.get(profile.id);
      if (!authRec) {
        throw new Error('Aucun identifiant local trouvé pour ce profil.');
      }
      const valid = await verifyPassword(
        currentPassword,
        authRec.password_hash,
        authRec.password_salt,
        authRec.iterations
      );
      if (!valid) {
        throw new Error('Mot de passe actuel incorrect.');
      }
      const next = await hashPassword(newPassword);
      await localDb.local_auth.update(profile.id, {
        password_hash: next.hash,
        password_salt: next.salt,
        iterations: next.iterations,
        updated_at: new Date().toISOString(),
      });
      await appendAuditLog(profile.id, 'UPDATE', 'local_auth', profile.id, 'Modification du mot de passe local');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onToast('Mot de passe local mis à jour (haché PBKDF2-SHA256).', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur lors du changement de mot de passe.', 'error');
    } finally {
      setUpdatingPwd(false);
    }
  };

  const isFirebaseGoogleOnly =
    isFirebaseConfigured &&
    !isSupabaseConfigured &&
    Boolean(auth.currentUser) &&
    !auth.currentUser?.providerData.some((p) => p.providerId === 'password');

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#526580]">
          Phase 1 · Administration personnelle · {syncStatusLabel(profile.sync_status)}
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
          Profil Inspecteur
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex flex-col items-center text-center">
              <img
                src={profile.avatar_url || DEFAULT_AVATAR}
                alt="Portrait de l'Inspecteur d'Orientation"
                referrerPolicy="no-referrer"
                className="h-24 w-24 rounded-full object-cover border border-[#DCE3EE]"
              />
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoUpload(e)}
                className="hidden"
              />
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Changer photo
                </button>
                {profile.avatar_url && (
                  <button
                    type="button"
                    onClick={() => void handleResetAvatar()}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#526580] hover:bg-[#F8FAFC]"
                    aria-label="Restaurer le portrait par défaut"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <h2 className="mt-4 font-display text-lg font-semibold text-[#0B1F3A]">
                {[profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Inspecteur'}
              </h2>
              <p className="mt-0.5 text-sm text-[#526580]">{profile.title}</p>
              <p className="mt-1 text-xs text-[#64748B]">{profile.drena || 'DRENA à définir'}</p>
            </div>

            <dl className="mt-6 space-y-3 border-t border-[#E8EEF6] pt-5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Rôle</dt>
                <dd className="font-medium text-[#0B1F3A]">
                  {effectiveAuthz?.isNationalAdmin ? 'Administrateur National' : 'Inspecteur d’Orientation'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">E-mail</dt>
                <dd className="truncate font-medium text-[#0B1F3A]">{profile.email}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Fuseau</dt>
                <dd className="font-mono text-xs text-[#0B1F3A]">{profile.timezone}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Devise</dt>
                <dd className="font-mono text-xs text-[#0B1F3A]">{profile.currency}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Dernière maj</dt>
                <dd className="text-xs text-[#526580] tabular-nums">{formatDateTimeFr(profile.updated_at)}</dd>
              </div>
            </dl>

            {effectiveAuthz && (
              <div className="mt-5 border-t border-[#E8EEF6] pt-4 text-left text-xs">
                <p className="font-semibold text-[#0B1F3A]">
                  {effectiveAuthz.isNationalAdmin
                    ? 'Autorisations de supervision'
                    : 'Établissement rattaché (1 compte = 1 étab.)'}
                </p>
                {effectiveAuthz.isNationalAdmin ? (
                  <p className="mt-1 text-[#526580]">
                    {effectiveAuthz.permissions
                      .map((p) => ADMIN_PERMISSION_META[p]?.label ?? p)
                      .join(' · ') || 'Supervision restreinte'}
                  </p>
                ) : assignedEstablishments.length === 0 ? (
                  <p className="mt-1 text-[#B45309]">
                    {effectiveAuthz.isCloudRestrictedUnassigned
                      ? 'En attente de rattachement à un établissement unique par l’Administrateur.'
                      : 'Coffre local autonome.'}
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-[#42556E]">
                    {assignedEstablishments.slice(0, 1).map((est) => (
                      <li key={est.id}>
                        • {est.name} ({est.drena})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handlePasswordChange}
            className="rounded-lg border border-[#DCE3EE] bg-white p-6 space-y-3.5"
          >
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              <KeyRound className="h-4 w-4" />
              <h3 className="font-display text-sm font-semibold">Sécurité du mot de passe</h3>
            </div>
            {isFirebaseGoogleOnly ? (
              <p className="text-xs leading-relaxed text-[#526580]">
                Ce compte est connecté via Google. La gestion du mot de passe s’effectue directement dans les paramètres de sécurité de votre compte Google.
              </p>
            ) : (
              <>
                {!isSupabaseConfigured && (
                  <div>
                    <label className="block text-xs font-medium text-[#526580]">Mot de passe actuel</label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#526580]">Nouveau mot de passe</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526580]">Confirmer</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={updatingPwd}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                >
                  {updatingPwd ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                </button>
              </>
            )}
          </form>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 rounded-lg border border-[#DCE3EE] bg-white p-6 space-y-5 self-start"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">Nom</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">Prénoms</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">Matricule fonction publique</label>
              <input
                type="text"
                value={matricule}
                onChange={(e) => setMatricule(e.target.value)}
                placeholder="Ex. 345678 A"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">Téléphone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+225 07 ..."
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">Fonction / Titre</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">DRENA de rattachement</label>
              <select
                value={drena}
                onChange={(e) => setDrena(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              >
                {CI_DRENA_LIST.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-[#0B1F3A]">Centre d’Information et d’Orientation (CIO) / Antenne</label>
              <input
                type="text"
                value={cioAntenna}
                onChange={(e) => setCioAntenna(e.target.value)}
                placeholder="Ex. CIO de Cocody"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-[#0B1F3A]">Notes administratives personnelles</label>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Repères de service, courriers en attente, contacts utiles..."
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-[#E8EEF6] pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-[#0B1F3A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Enregistrement...' : 'Enregistrer le profil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

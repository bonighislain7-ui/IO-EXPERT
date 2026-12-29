import {useEffect, useState, type FormEvent} from 'react';
import {AlertCircle, Lock, ShieldCheck, X} from 'lucide-react';
import {
  appendAuditLog,
  getConfidentialVaultMeta,
  saveConfidentialVaultMeta,
} from '../db/localDb';
import {deriveConfidentialKey, hashPassword, verifyPassword} from '../lib/crypto';

interface ConfidentialGateModalProps {
  open: boolean;
  ownerId: string;
  onUnlocked: (key: CryptoKey) => void;
  onCancel: () => void;
}

export function ConfidentialGateModal({
  open,
  ownerId,
  onUnlocked,
  onCancel,
}: ConfidentialGateModalProps) {
  const [hasVault, setHasVault] = useState<boolean | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPasscode('');
    setConfirmPasscode('');
    setError(null);
    let active = true;
    void getConfidentialVaultMeta(ownerId).then((meta) => {
      if (active) setHasVault(Boolean(meta));
    });
    return () => {
      active = false;
    };
  }, [open, ownerId]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passcode.length < 6) {
      setError('Le code confidentiel doit comporter au moins 6 caractères.');
      return;
    }

    setLoading(true);
    try {
      if (!hasVault) {
        if (passcode !== confirmPasscode) {
          setError('Les deux codes confidentiels ne correspondent pas.');
          return;
        }
        const hashed = await hashPassword(passcode);
        await saveConfidentialVaultMeta(ownerId, {
          ...hashed,
          updated_at: new Date().toISOString(),
        });
        const key = await deriveConfidentialKey(passcode, hashed.salt, hashed.iterations);
        await appendAuditLog(
          ownerId,
          'UNLOCK_CONFIDENTIAL',
          'confidential_vault',
          null,
          'Déverrouillage session des notes confidentielles'
        );
        onUnlocked(key);
      } else {
        const meta = await getConfidentialVaultMeta(ownerId);
        if (!meta) throw new Error('Configuration confidentielle introuvable.');
        const valid = await verifyPassword(passcode, meta.hash, meta.salt, meta.iterations);
        if (!valid) {
          setError('Code confidentiel incorrect.');
          await appendAuditLog(
            ownerId,
            'DENIED_CONFIDENTIAL',
            'confidential_vault',
            null,
            'Tentative refusée de déverrouillage confidentiel'
          );
          return;
        }
        const key = await deriveConfidentialKey(passcode, meta.salt, meta.iterations);
        await appendAuditLog(
          ownerId,
          'UNLOCK_CONFIDENTIAL',
          'confidential_vault',
          null,
          'Déverrouillage session des notes confidentielles'
        );
        onUnlocked(key);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de déverrouillage.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-lg border border-[#DCE3EE] bg-white p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[#0B1F3A]">
            {hasVault ? <Lock className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            <h3 className="font-display text-lg font-semibold">
              {hasVault === false
                ? 'Configurer l’accès confidentiel'
                : 'Autorisation confidentielle requise'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#526580]">
          {hasVault === false
            ? 'Créez un code confidentiel (6 caractères minimum) pour chiffrer les notes sensibles d’entretiens et de santé/accessibilité dans IndexedDB (AES-GCM 256-bit).'
            : 'Saisissez votre code confidentiel pour consulter ou modifier les notes protégées pendant cette session. La clé reste uniquement en mémoire vive.'}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#991B1B]" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#0B1F3A]">
              {hasVault === false ? 'Nouveau code confidentiel' : 'Code confidentiel'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Minimum 6 caractères"
              className="mt-1.5 w-full rounded-md border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
            />
          </div>

          {hasVault === false && (
            <div>
              <label className="block text-sm font-medium text-[#0B1F3A]">
                Confirmer le code
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#CBD5E1] px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || hasVault === null}
              className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
            >
              {loading
                ? 'Vérification...'
                : hasVault === false
                ? 'Activer et déverrouiller'
                : 'Déverrouiller'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

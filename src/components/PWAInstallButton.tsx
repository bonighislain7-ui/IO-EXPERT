import {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'panel';
}

export function PWAInstallButton({variant = 'panel'}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'sidebar') return null;
    return (
      <p className="text-sm text-[#16A34A] font-medium">
        Application installée sur cet appareil (mode autonome actif).
      </p>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'sidebar'
            ? 'flex w-full items-center justify-center gap-2 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap'
            : 'inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        Installer l’application
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'flex w-full items-center justify-center gap-2 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap'
              : 'inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] transition-colors hover:bg-[#F6F8FB] whitespace-nowrap'
          }
        >
          <Share className="h-4 w-4 shrink-0" />
          Installer sur iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                  Installer IO EXPERT sur iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-md p-1 text-[#526580] hover:bg-[#EFF3F8]"
                  aria-label="Fermer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#42556E]">
                <li>1. Appuyez sur le bouton Partager dans la barre Safari.</li>
                <li>2. Faites défiler et choisissez Sur l’écran d’accueil.</li>
                <li>3. Validez en appuyant sur Ajouter.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'panel') {
    return (
      <p className="text-sm text-[#526580]">
        Sur Android (Chrome/Edge) ou ordinateur, utilisez l’icône d’installation du navigateur dans la barre d’adresse lorsque l’option est proposée.
      </p>
    );
  }

  return null;
}

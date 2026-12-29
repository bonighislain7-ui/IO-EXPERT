import {Component, type ErrorInfo, type ReactNode} from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Erreur inattendue de l’application.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary IO EXPERT:', error, info);
  }

  private handleReload = () => {
    const reloadNow = () => {
      window.location.reload();
    };
    if (typeof navigator !== 'undefined' && navigator.onLine && 'caches' in window) {
      void (async () => {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
          }
        } catch {
          // Ignore cache cleanup errors and reload anyway
        } finally {
          reloadNow();
        }
      })();
      return;
    }
    reloadNow();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyDetail = this.state.errorMessage;
    try {
      const parsed = JSON.parse(this.state.errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed.error && parsed.operationType) {
        friendlyDetail = `Erreur Firebase (${parsed.operationType}${parsed.path ? ` · ${parsed.path}` : ''}) : ${parsed.error}`;
      }
    } catch {
      // Message texte standard
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] p-6">
        <div className="w-full max-w-lg rounded-lg border border-[#FECACA] bg-white p-6">
          <h1 className="font-display text-lg font-semibold text-[#0B1F3A]">
            Une erreur est survenue
          </h1>
          <p className="mt-2 text-sm text-[#526580]">
            Vos données locales enregistrées dans IndexedDB restent protégées.
          </p>
          <p className="mt-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-xs text-[#991B1B] break-words">
            {friendlyDetail}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
          >
            Recharger IO EXPERT
          </button>
        </div>
      </div>
    );
  }
}

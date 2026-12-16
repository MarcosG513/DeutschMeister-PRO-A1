import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import {
  deleteUserAccountUnified,
  reauthenticateCurrentUserUnified,
} from '../services/authService';

const DeleteAccountDialog = ({
  isOpen,
  onClose,
  user,
  auth,
  onDeleted,
}) => {
  const dialogRef = useRef(null);
  const titleId = useId();
  const passwordId = useId();
  const [busy, setBusy] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setErrorMsg(null);
      setNeedsReauth(false);
      setPassword('');
    }
  }

  const providerIds = (user?.providerData || []).map((p) => p?.providerId).filter(Boolean);
  const usesGoogle = providerIds.includes('google.com');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e) => {
      e.preventDefault();
      if (!busy) onClose?.();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [busy, onClose]);

  const executeDeletion = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteUserAccountUnified({ authInstance: auth });
      onDeleted?.();
      onClose?.();
    } catch (err) {
      const msg = String(err?.message || err?.code || '');
      if (
        msg.includes('REQUIRES_RECENT_LOGIN') ||
        msg.includes('requires-recent-login') ||
        err?.code === 'functions/failed-precondition'
      ) {
        setNeedsReauth(true);
        setErrorMsg(
          'Por seguridad, confirma tu identidad reciente antes de completar el borrado definitivo.'
        );
      } else {
        setErrorMsg(msg || 'No se pudo eliminar la cuenta. Inténtalo de nuevo.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReauthAndDelete = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await reauthenticateCurrentUserUnified({ authInstance: auth, password });
      await deleteUserAccountUnified({ authInstance: auth });
      onDeleted?.();
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo confirmar tu identidad. Verifica tus datos e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="m-auto w-[min(94vw,520px)] max-h-[90dvh] rounded-3xl border border-rose-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/70 backdrop:backdrop-blur-xs overflow-hidden"
    >
      <div className="flex flex-col max-h-[90dvh]">
        <header className="flex items-start justify-between gap-3 px-5 py-4 bg-rose-700 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert size={22} className="shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="text-base sm:text-lg font-extrabold leading-snug">
              Eliminar cuenta permanentemente
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Cerrar confirmación de eliminación"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer disabled:opacity-50"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm text-slate-700">
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs sm:text-sm font-semibold leading-relaxed">
              Esta acción es irreversible y borra de inmediato tu cuenta y todos tus datos asociados en la nube y en este dispositivo.
            </p>
          </div>

          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
            <li>Cuenta de acceso ({user?.email || 'usuario actual'}) y registro de autorización.</li>
            <li>Progreso completo (A1–B1, pirámide, rachas y simulacros).</li>
            <li>Mazo de repaso inteligente, tarjetas desbloqueadas, notas y lecturas guardadas.</li>
            <li>Historial de chat con el Tutor IA y almacenamiento local del navegador/dispositivo.</li>
          </ul>

          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {needsReauth && (
            <form onSubmit={handleReauthAndDelete} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-bold text-slate-800">
                Verificación de seguridad requerida:
              </p>
              {usesGoogle ? (
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                  <span>Confirmar con Google y eliminar cuenta</span>
                </button>
              ) : (
                <>
                  <div>
                    <label htmlFor={passwordId} className="block text-xs font-bold text-slate-700 mb-1">
                      Introduce tu contraseña actual
                    </label>
                    <input
                      id={passwordId}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      disabled={busy}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !password}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                    <span>Verificar y eliminar definitivamente</span>
                  </button>
                </>
              )}
            </form>
          )}
        </div>

        <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          {!needsReauth && (
            <button
              type="button"
              disabled={busy}
              onClick={executeDeletion}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
              <span>Sí, eliminar todo permanentemente</span>
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
};

export default DeleteAccountDialog;

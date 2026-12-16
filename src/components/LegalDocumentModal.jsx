import { useEffect, useId, useRef, useState } from 'react';
import { X, ShieldCheck, FileText, Building2, Bot, ExternalLink } from 'lucide-react';
import { APP_VERSION } from '../config/appVersion';

export const LEGAL_CONSENT_VERSION = '2026-12-v1';

const LEGAL_TABS = [
  { id: 'privacy', label: 'Privacidad', icon: ShieldCheck },
  { id: 'terms', label: 'Términos', icon: FileText },
  { id: 'impressum', label: 'Aviso Legal', icon: Building2 },
  { id: 'ai', label: 'Transparencia IA', icon: Bot },
];

const LegalDocumentModal = ({ isOpen, initialTab = 'privacy', onClose }) => {
  const [activeTab, setActiveTab] = useState(initialTab || 'privacy');
  const syncKey = `${Boolean(isOpen)}|${initialTab || 'privacy'}`;
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);
  const dialogRef = useRef(null);
  const titleId = useId();

  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }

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
      onClose?.();
    };
    const handleClick = (e) => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const clickedBackdrop =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if (clickedBackdrop || e.target === dialog) {
        onClose?.();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('click', handleClick);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('click', handleClick);
    };
  }, [onClose]);

  const handleTabKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = LEGAL_TABS[(idx + 1) % LEGAL_TABS.length];
      setActiveTab(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = LEGAL_TABS[(idx - 1 + LEGAL_TABS.length) % LEGAL_TABS.length];
      setActiveTab(prev.id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab(LEGAL_TABS[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab(LEGAL_TABS[LEGAL_TABS.length - 1].id);
    }
  };

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="m-auto w-[min(94vw,760px)] max-h-[90dvh] rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/65 backdrop:backdrop-blur-xs overflow-hidden"
    >
      <div className="flex flex-col max-h-[90dvh]">
        <header className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 bg-slate-900 text-white shrink-0 border-b border-slate-800">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Información Legal y Privacidad · v{APP_VERSION}
            </p>
            <h2 id={titleId} className="text-base sm:text-lg font-extrabold leading-snug">
              DeutschMeister PRO A1–B1
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar información legal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div
          role="tablist"
          aria-label="Secciones legales"
          className="flex flex-wrap gap-1.5 px-4 sm:px-6 py-2.5 bg-slate-100 border-b border-slate-200 shrink-0"
        >
          {LEGAL_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`legal-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`legal-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  selected
                    ? 'bg-indigo-700 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300'
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-sm text-slate-700 leading-relaxed">
          {activeTab === 'privacy' && (
            <div role="tabpanel" id="legal-panel-privacy" aria-labelledby="legal-tab-privacy" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-base font-extrabold text-slate-900">
                  Política de Privacidad (RGPD / DSGVO &amp; TDDDG § 25)
                </h3>
                <a
                  href="/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline min-h-[44px]"
                >
                  <span>Abrir versión web completa</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
              <p>
                <strong>Versión legal:</strong> <code>{LEGAL_CONSENT_VERSION}</code>. No vendemos datos ni mostramos publicidad. La versión actual es gratuita y{' '}
                <strong>no procesa pagos, suscripciones ni reembolsos</strong>.
              </p>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-xs sm:text-sm space-y-1">
                <p className="font-bold text-slate-900">Responsable del tratamiento (Art. 13 RGPD):</p>
                <p><strong>Nombre / Titular:</strong> Marcos Guillermo Mogollón Ortega</p>
                <p><strong>Dirección postal emplazable:</strong> Am Dornbusch 4, 31303 Burgdorf, Alemania</p>
                <p>
                  <strong>Contacto:</strong>{' '}
                  <a href="mailto:mgmogollon13@gmail.com" className="font-semibold text-indigo-700 underline">
                    mgmogollon13@gmail.com
                  </a>{' '}
                  ·{' '}
                  <a href="tel:+491759456068" className="font-semibold text-indigo-700 underline">
                    +49 175 9456068
                  </a>
                </p>
                <p>
                  <strong>Servicios cubiertos:</strong> Aplicación web/PWA <code>https://deutschmeister-pro.web.app</code> y aplicación Android <code>com.deutschmeister.app</code>.
                </p>
              </div>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Datos tratados:</strong> cuenta y acceso autorizado (nombre, correo, identificador, foto de perfil opcional, estado y registro de consentimiento), progreso educativo, tarjetas de repaso, notas personales y hasta los últimos 40 mensajes con el tutor.
                </li>
                <li>
                  <strong>Subprocesadores activos y transferencias EE. UU.:</strong> Google Firebase (Authentication, Firestore, Cloud Storage, Hosting y Cloud Functions v2 en <code>us-central1</code>) y Google Gemini API (evaluación, análisis transitorio de fotos sin EXIF y transcripción/voz educativa sin guardar archivos personales en la nube), bajo <em>EU–U.S. Data Privacy Framework (DPF)</em> y Cláusulas Contractuales Tipo (SCCs). En reconocimiento de voz local participa el motor de voz de tu dispositivo o navegador.
                </li>
                <li>
                  <strong>Cero cookies de rastreo ni fuentes externas (TDDDG § 25):</strong> la app realiza <strong>0</strong> peticiones a Google Fonts o CDNs externos, no usa cookies publicitarias ni analytics y emplea únicamente almacenamiento técnico estrictamente necesario para sesión y modo sin conexión.
                </li>
                <li>
                  <strong>Tus derechos (Art. 15–22 RGPD):</strong> descarga una copia en JSON desde tu Perfil o elimina tu cuenta permanentemente (en Perfil, en la pantalla de espera o en{' '}
                  <a href="/delete-account.html" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-700 underline">
                    /delete-account.html
                  </a>
                  ).
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'terms' && (
            <div role="tabpanel" id="legal-panel-terms" aria-labelledby="legal-tab-terms" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-base font-extrabold text-slate-900">Términos de Uso</h3>
                <a
                  href="/terms.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline min-h-[44px]"
                >
                  <span>Abrir versión web completa</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Uso educativo independiente:</strong> herramienta personal de práctica de alemán (niveles A1 a B1) mediante cuenta autorizada para la Aplicación web/PWA <code>https://deutschmeister-pro.web.app</code> y aplicación Android <code>com.deutschmeister.app</code>.
                </li>
                <li>
                  <strong>Aplicación gratuita, sin cobros ni anuncios:</strong> la versión actual es gratuita; no existen compras integradas, suscripciones, pagos ni reembolsos, ni publicidad de terceros.
                </li>
                <li>
                  <strong>No afiliación institucional:</strong> DeutschMeister PRO no está afiliada, patrocinada ni avalada por el Goethe-Institut, telc gGmbH, el BAMF ni otras entidades mencionadas en contextos de práctica.
                </li>
                <li>
                  <strong>Evaluaciones orientativas:</strong> las puntuaciones y correcciones asistidas por inteligencia artificial no constituyen calificación ni certificación oficial.
                </li>
                <li>
                  <strong>Modo Foto y uso responsable:</strong> no subas documentos de identidad, datos sensibles ni fotografías de terceras personas sin su permiso.
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'impressum' && (
            <div role="tabpanel" id="legal-panel-impressum" aria-labelledby="legal-tab-impressum" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-base font-extrabold text-slate-900">Aviso Legal (Impressum — DDG § 5)</h3>
                <a
                  href="/impressum.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline min-h-[44px]"
                >
                  <span>Abrir versión web completa</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p><strong>Nombre / Titular:</strong> Marcos Guillermo Mogollón Ortega</p>
                <p><strong>Dirección postal emplazable:</strong> Am Dornbusch 4, 31303 Burgdorf, Alemania</p>
                <p>
                  <strong>Correo electrónico:</strong>{' '}
                  <a href="mailto:mgmogollon13@gmail.com" className="font-semibold text-indigo-700 underline">
                    mgmogollon13@gmail.com
                  </a>
                </p>
                <p>
                  <strong>Contacto rápido:</strong>{' '}
                  <a href="tel:+491759456068" className="font-semibold text-indigo-700 underline">
                    +49 175 9456068
                  </a>
                </p>
                <p>
                  <strong>Servicios cubiertos:</strong> Aplicación web/PWA <code>https://deutschmeister-pro.web.app</code> y aplicación Android <code>com.deutschmeister.app</code>.
                </p>
              </div>
              <p className="text-xs text-slate-600">
                Aplicación educativa independiente y gratuita (sin pagos, suscripciones ni publicidad de terceros).
              </p>
            </div>
          )}

          {activeTab === 'ai' && (
            <div role="tabpanel" id="legal-panel-ai" aria-labelledby="legal-tab-ai" className="space-y-3.5">
              <h3 className="text-base font-extrabold text-slate-900">
                Transparencia de Inteligencia Artificial (EU AI Act Art. 50)
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Interacción con IA:</strong> el Tutor de Alemán, el Simulador de Conversación y Llamada, el Corrector de Redacciones, el Modo Foto, los Generadores de Lecturas/Cuentos/Quizzes y las voces de práctica utilizan inteligencia artificial.
                </li>
                <li>
                  <strong>Contenido y voz sintética:</strong> las locuciones en alemán de la plataforma e historias generadas son voces e ilustraciones sintéticas para fines didácticos.
                </li>
                <li>
                  <strong>Sin validez certificadora:</strong> las notas y diagnósticos son orientativos y no reemplazan exámenes oficiales ni evaluación docente humana.
                </li>
              </ul>
            </div>
          )}
        </div>

        <footer className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer transition"
          >
            Entendido
          </button>
        </footer>
      </div>
    </dialog>
  );
};

export default LegalDocumentModal;

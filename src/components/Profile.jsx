import { useState, useEffect, useMemo, useRef } from 'react';
import { chapters, goetheModules, studyPlanModules } from '../data/chapters';
import { 
  User, Mail, Lock, RefreshCw, CheckCircle2, 
  ShieldCheck, FileText, Building2, Bot,
  ArrowLeft, Edit3, Trash2, ExternalLink, LogOut, Check, AlertCircle,
  CloudDownload, Loader2, Download, Volume2, Square,
  Mic, Headphones, PenTool, BookOpen, BookMarked, Compass, Sparkles
} from 'lucide-react';
import AdminAccessPanel from './AdminAccessPanel';
import InstallInstructionsModal from './InstallInstructionsModal';
import LegalDocumentModal from './LegalDocumentModal';
import DeleteAccountDialog from './DeleteAccountDialog';
import localforage from 'localforage';
import { APP_VERSION } from '../config/appVersion';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  getDailyStudyStreak,
  getStudiedCardsCount,
  getMasteredCardsCount,
  getMasteredCardsCountSync,
  getCompletedModuleIds,
  getLearningProfile,
  getLearningProfileSync,
  saveLearningProfile,
  getLearningMethod,
  getLearningMethodSync,
  saveLearningMethod,
  getStreakSummary,
  getStreakSummarySync,
  getSkillProgressSummary,
  getSkillProgressSummarySync,
  getTelemetryMetadataSync,
  isTelemetryRecordingPaused,
  setTelemetryRecordingPaused,
  resetDevTelemetryClean,
  countUniqueVocabularyCards,
} from '../utils/helpers';
import { getSrsStats, getSrsStatsSync } from '../services/srsBridgeService';
import { syncCloudMediaToLocal, getOfflineSyncStats } from '../services/syncMediaService';
import { getSavedPlaybackSpeed, setSavedPlaybackSpeed, playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { signInWithGoogleUnified, signOutUnified, exportUserDataUnified } from '../services/authService';
import {
  EmailAuthProvider,
  linkWithCredential,
  signInWithEmailAndPassword
} from 'firebase/auth';

const AVATARS = ['🦊', '🦉', '🐼', '🦁', '🐯', '🐸', '🦄', '🦖', '🚀', '👑', '⚡', '🎓'];

const Profile = ({ onExit, user, auth, accessRole = 'user', isAdmin: passedIsAdmin = false, initialSection = null, studiedCardsCount, masteredCardsCount = 0, unlockedCardsCount = 0, totalCardsCount, canInstallPWA: passedCanInstall = false, onInstallApp, showWebInstallCard: passedShowWebInstallCard, onOpenOnboarding, onOpenPyramidDiagnostic }) => {
  const isAdminUser = passedIsAdmin === true || accessRole === 'admin';
  const adminSectionRef = useRef(null);
  useEffect(() => {
    if (initialSection === 'admin' && isAdminUser && adminSectionRef.current) {
      const timer = setTimeout(() => {
        adminSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [initialSection, isAdminUser]);
  const resolvedTotalCardsCount = useMemo(() => {
    const provided = Number(totalCardsCount);
    if (Number.isFinite(provided) && provided > 0) return provided;
    return countUniqueVocabularyCards(chapters);
  }, [totalCardsCount]);
  const [legalModalTab, setLegalModalTab] = useState(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(
    () => initialSection === 'delete-account'
  );
  const [prevInitialSection, setPrevInitialSection] = useState(initialSection);
  const [isExportingData, setIsExportingData] = useState(false);

  if (initialSection !== prevInitialSection) {
    setPrevInitialSection(initialSection);
    if (initialSection === 'delete-account') {
      setIsDeleteDialogOpen(true);
    }
  }
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoginMode, setIsLoginMode] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState(() => {
    return localStorage.getItem('dm_user_avatar') || '🦊';
  });
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [streak, setStreak] = useState(0);
  const [streakSummary, setStreakSummary] = useState(() => getStreakSummarySync());
  const [skillProgress, setSkillProgress] = useState(() => getSkillProgressSummarySync());
  const [srsStats, setSrsStats] = useState(() => getSrsStatsSync());
  const [studiedCount, setStudiedCount] = useState(studiedCardsCount || 0);
  const [masteredCount, setMasteredCount] = useState(() =>
    Math.max(getMasteredCardsCountSync(), masteredCardsCount || 0)
  );
  const [devPaused, setDevPaused] = useState(() => isTelemetryRecordingPaused());
  const [telemetryMeta, setTelemetryMeta] = useState(() => getTelemetryMetadataSync());
  const [devResetConfirmOpen, setDevResetConfirmOpen] = useState(false);
  const [devResetBusy, setDevResetBusy] = useState(false);
  const [devResetStatus, setDevResetStatus] = useState(null);
  const [completedModulesCount, setCompletedModulesCount] = useState(0);
  const [learningProfile, setLearningProfile] = useState(() => getLearningProfileSync());
  const [learningMethod, setLearningMethod] = useState(() => getLearningMethodSync());
  const [isSyncingMedia, setIsSyncingMedia] = useState(false);
  const [mediaSyncProgress, setMediaSyncProgress] = useState(null);
  const [lastMediaSync, setLastMediaSync] = useState(null);
  const [syncSuccessMessage, setSyncSuccessMessage] = useState(null);
  const [offlineStats, setOfflineStats] = useState({ visualsCached: 0, audiosCached: 0, storiesCached: 0 });
  const [voiceSpeed, setVoiceSpeed] = useState(() => getSavedPlaybackSpeed());
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  const validCurriculumIds = useMemo(
    () => new Set([...studyPlanModules.map((m) => m.id), ...goetheModules.map((g) => g.id)]),
    []
  );

  // Detección PWA reactiva compartida mediante hook dedicado
  const {
    showWebInstallCard,
    showInstallInstructionsModal: showInstructionsModal,
    setShowInstallInstructionsModal: setShowInstructionsModal,
    handleInstallApp: handleInstallClick,
  } = usePWAInstall({
    initialCanInstall: passedCanInstall,
    onInstallOverride: onInstallApp,
    showCardOverride: passedShowWebInstallCard,
  });

  const isRegistered = user && user.isAnonymous === false;

  const effectiveStudiedCount = Math.max(studiedCount, studiedCardsCount || 0);
  const effectiveMasteredCount = Math.max(masteredCount, masteredCardsCount || 0);
  const progressPercent = resolvedTotalCardsCount > 0 
    ? Math.min(100, Math.round((effectiveMasteredCount / resolvedTotalCardsCount) * 100)) 
    : 0;

  const totalGoetheModules = studyPlanModules.length + goetheModules.length;
  const goethePercent = Math.min(100, Math.round((completedModulesCount / totalGoetheModules) * 100));

  useEffect(() => {
    const loadGamificationData = async () => {
      try {
        const curStreak = await getDailyStudyStreak();
        setStreak(curStreak);

        const [curStudied, curMastered] = await Promise.all([
          getStudiedCardsCount(),
          getMasteredCardsCount(),
        ]);
        setStudiedCount(Math.max(curStudied, studiedCardsCount || 0));
        setMasteredCount(Math.max(curMastered, masteredCardsCount || 0));
        setTelemetryMeta(getTelemetryMetadataSync());
        setDevPaused(isTelemetryRecordingPaused());

        const rawCompletedIds = await getCompletedModuleIds();
        const filteredCompletedCount = (rawCompletedIds || []).filter((id) =>
          validCurriculumIds.has(id)
        ).length;
        setCompletedModulesCount(filteredCompletedCount);

        const [curSummary, curSkills, curSrs, curLp, curMethod] = await Promise.all([
          getStreakSummary(),
          getSkillProgressSummary(),
          getSrsStats(),
          getLearningProfile(),
          getLearningMethod(),
        ]);
        if (curSummary) setStreakSummary(curSummary);
        if (curSkills) setSkillProgress(curSkills);
        if (curSrs) setSrsStats(curSrs);
        if (curLp) setLearningProfile(curLp);
        if (curMethod) setLearningMethod(curMethod);
      } catch (loadErr) {
        console.error("Error cargando datos de gamificación:", loadErr);
      }
    };

    loadGamificationData();

    window.addEventListener('studyActivityUpdated', loadGamificationData);
    window.addEventListener('cardStudiedUpdated', loadGamificationData);
    window.addEventListener('cardsMasteredUpdated', loadGamificationData);
    window.addEventListener('moduleCompletedUpdated', loadGamificationData);
    window.addEventListener('skillActivityUpdated', loadGamificationData);
    window.addEventListener('skillProgressUpdated', loadGamificationData);
    window.addEventListener('devTelemetryPauseUpdated', loadGamificationData);
    window.addEventListener('srsDeckUpdated', loadGamificationData);
    window.addEventListener('learningProfileUpdated', loadGamificationData);
    window.addEventListener('learningMethodUpdated', loadGamificationData);

    return () => {
      window.removeEventListener('studyActivityUpdated', loadGamificationData);
      window.removeEventListener('cardStudiedUpdated', loadGamificationData);
      window.removeEventListener('cardsMasteredUpdated', loadGamificationData);
      window.removeEventListener('moduleCompletedUpdated', loadGamificationData);
      window.removeEventListener('skillActivityUpdated', loadGamificationData);
      window.removeEventListener('skillProgressUpdated', loadGamificationData);
      window.removeEventListener('devTelemetryPauseUpdated', loadGamificationData);
      window.removeEventListener('srsDeckUpdated', loadGamificationData);
      window.removeEventListener('learningProfileUpdated', loadGamificationData);
      window.removeEventListener('learningMethodUpdated', loadGamificationData);
    };
  }, [studiedCardsCount, masteredCardsCount, unlockedCardsCount, resolvedTotalCardsCount, validCurriculumIds]);

  // Sincronización reactiva de velocidad global ('0.75x' / '1.0x') y limpieza de audio al desmontar
  useEffect(() => {
    const syncSpeed = (e) => {
      const next = e?.detail !== undefined ? e.detail : getSavedPlaybackSpeed();
      setVoiceSpeed(next);
    };
    window.addEventListener('dm-speed-changed', syncSpeed);
    return () => {
      window.removeEventListener('dm-speed-changed', syncSpeed);
      stopCurrentAudio();
    };
  }, []);

  const handleSelectVoiceSpeed = (nextSpeed) => {
    const valid = setSavedPlaybackSpeed(nextSpeed);
    setVoiceSpeed(valid);
  };

  const handleTestVoice = () => {
    if (isTestingVoice) {
      stopCurrentAudio();
      setIsTestingVoice(false);
      return;
    }
    setIsTestingVoice(true);
    playGermanAudio("Hallo! Ich lerne Deutsch mit DeutschMeister.", {
      voice: "Charon",
      type: "sentence",
      speed: voiceSpeed,
      onEnd: () => setIsTestingVoice(false),
      onError: () => setIsTestingVoice(false)
    });
  };

  const refreshOfflineStats = async () => {
    try {
      const stats = await getOfflineSyncStats();
      if (stats.lastSyncTime) setLastMediaSync(stats.lastSyncTime);
      setOfflineStats({
        visualsCached: stats.visualsCached || 0,
        audiosCached: stats.audiosCached || 0,
        storiesCached: stats.storiesCached || 0
      });
    } catch {
      // Caché offline aún no inicializada
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stats = await getOfflineSyncStats();
        if (!active) return;
        if (stats.lastSyncTime) setLastMediaSync(stats.lastSyncTime);
        setOfflineStats({
          visualsCached: stats.visualsCached || 0,
          audiosCached: stats.audiosCached || 0,
          storiesCached: stats.storiesCached || 0
        });
      } catch {
        // Ignorar en arranque sin IndexedDB
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSyncMedia = async () => {
    if (isSyncingMedia) return;
    setIsSyncingMedia(true);
    setMediaSyncProgress(null);
    setSyncSuccessMessage(null);
    setError(null);
    try {
      const res = await syncCloudMediaToLocal((prog) => {
        setMediaSyncProgress(prog);
      });
      if (res.success) {
        setLastMediaSync(res.lastSyncTime);
        await refreshOfflineStats();
        const msg = `¡Sincronización sin internet completada! Tienes ${res.visualsSynced || 0} medios visuales, ${res.audiosSynced || 0} audios de pronunciación (incluyendo cuentos y lecturas) y ${res.storiesSynced || 0} cuentos por capítulo guardados en la memoria de tu teléfono para estudiar al instante sin conexión.`;
        setSyncSuccessMessage(msg);
        window.dispatchEvent(new CustomEvent('mediaSyncCompleted', { 
          detail: { 
            syncedCount: res.syncedCount,
            visualsSynced: res.visualsSynced,
            audiosSynced: res.audiosSynced,
            storiesSynced: res.storiesSynced
          } 
        }));
      } else {
        setError(`Error en la sincronización: ${res.error || 'Error desconocido'}`);
      }
    } catch (err) {
      setError(`Error en la sincronización: ${err.message}`);
    } finally {
      setIsSyncingMedia(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setIsLoading(true);
    setError(null);
    setMessage(null);

    const targetAuth = auth || (user && user.auth);
    const currentUser = targetAuth?.currentUser || user;

    if (isLoginMode) {
      // MODO INICIAR SESIÓN (Recupera sesión existente)
      try {
        if (!targetAuth) throw new Error("Servicio de autenticación no disponible");
        await signInWithEmailAndPassword(targetAuth, email, password);
        setMessage("¡Sesión iniciada con éxito! Tu progreso ha sido restaurado.");
      } catch (err) {
        console.warn("Error iniciando sesión:", err?.code || err?.message);
        if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
          setError("Correo o contraseña incorrectos. Por favor verifica tus credenciales.");
        } else {
          setError(err.message || "Error al iniciar sesión. Por favor intenta de nuevo.");
        }
      } finally {
        setIsLoading(false);
      }
    } else {
      // MODO VINCULAR CUENTA (Upgrade de anónimo a permanente)
      try {
        const credential = EmailAuthProvider.credential(email, password);
        if (currentUser && currentUser.isAnonymous) {
          await linkWithCredential(currentUser, credential);
          setMessage("¡Cuenta vinculada con éxito! Tu progreso ahora está guardado en la nube.");
        } else if (targetAuth) {
          await signInWithEmailAndPassword(targetAuth, email, password);
          setMessage("¡Sesión iniciada con éxito!");
        }
      } catch (err) {
        console.warn("Error vinculando credencial:", err?.code || err?.message);
        if ((err.code === 'auth/credential-already-in-use' || err.code === 'auth/email-already-in-use') && targetAuth) {
          try {
            await signInWithEmailAndPassword(targetAuth, email, password);
            setMessage("¡Esta cuenta ya existía y tu sesión fue restaurada con éxito!");
          } catch {
            setError("Esta cuenta ya existe. La contraseña ingresada no coincide.");
          }
        } else {
          setError(err.message || "No se pudo vincular la cuenta. Revisa tus datos e inténtalo de nuevo.");
        }
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError(null);
    setMessage(null);
    const targetAuth = auth || (user && user.auth);
    try {
      const res = await signInWithGoogleUnified({
        authInstance: targetAuth,
        isLoginMode,
        allowAnonymousLink: true
      });
      if (res?.message) setMessage(res.message);
    } catch (err) {
      setError(err?.message || "No se pudo completar el inicio de sesión con Google.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    const targetAuth = auth || (user && user.auth);
    if (!targetAuth) return;
    setIsLoading(true);
    setError(null);
    try {
      await signOutUnified({ authInstance: targetAuth });
      setMessage("Sesión cerrada.");
    } catch {
      setError("Error al cerrar sesión.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteUser = () => {
    const targetAuth = auth || (user && user.auth);
    const currentUser = targetAuth?.currentUser || user;
    if (!currentUser) return;
    setIsDeleteDialogOpen(true);
  };

  const handleExportUserData = async () => {
    setIsExportingData(true);
    setError(null);
    setMessage(null);
    try {
      const cloudData = await exportUserDataUnified();
      let missionNotes = null;
      try {
        const rawNotes = localStorage.getItem('dm_mission_notes_v1');
        missionNotes = rawNotes ? JSON.parse(rawNotes) : null;
      } catch {
        missionNotes = null;
      }
      const readleStore = localforage.createInstance({ name: 'DeutschMeisterReadlePRO', storeName: 'readle_library_state' });
      const booksStore = localforage.createInstance({ name: 'DeutschMeisterSerializedBooks', storeName: 'serialized_books_state' });
      const [customStories, savedWords, serializedBooks] = await Promise.all([
        readleStore.getItem('dm_custom_readle_stories').catch(() => null),
        readleStore.getItem('dm_saved_story_words').catch(() => null),
        booksStore.getItem('dm_serialized_books_v1').catch(() => null),
      ]);

      const exportBundle = {
        ...cloudData,
        localPersonalData: {
          missionNotes,
          customStories,
          savedWords,
          serializedBooks,
        },
      };
      const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deutschmeister-mis-datos-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Copia de tus datos descargada en formato JSON.');
    } catch (err) {
      setError(err?.message || 'No se pudo exportar tus datos en este momento.');
    } finally {
      setIsExportingData(false);
    }
  };

  return (
    <div className="min-h-[100svh] w-full bg-[#f7f9fb] text-slate-900 pb-24 md:pb-12 animate-in fade-in duration-300">
      {/* Header Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-sm px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-8 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button 
            onClick={onExit} 
            className="min-h-[40px] min-w-[40px] p-2 rounded-full hover:bg-slate-100 text-slate-700 transition active:scale-95 cursor-pointer shrink-0 flex items-center justify-center"
            aria-label="Volver"
          >
            <ArrowLeft size={22} />
          </button>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2 truncate">
            <User className="text-blue-600 shrink-0" size={20} />
            <span className="truncate">Perfil y Configuración</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold bg-blue-50 text-blue-700 px-3 py-1.5 rounded-full border border-blue-200">
            Goethe A1–B1
          </span>
          <span className="hidden sm:inline-flex text-xs font-bold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-full border border-slate-200">
            Versión {APP_VERSION}
          </span>
        </div>
      </header>

      {/* Main Content Layout */}
      <main className="max-w-6xl mx-auto p-4 sm:p-6 md:p-8 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Column: Auth & PRO Panel */}
          <div className="col-span-1 lg:col-span-7 space-y-6">
            
            {/* Identity & Auth Card */}
            <section className="bg-white rounded-3xl p-6 sm:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-200 flex flex-col items-center text-center">
              
              {/* Avatar Selector Gamificado */}
              <div className="relative mb-4 flex flex-col items-center">
                <div className="w-24 h-24 rounded-full bg-slate-100 border-4 border-white shadow-md flex items-center justify-center text-5xl select-none relative">
                  <span aria-hidden="true">{selectedAvatar}</span>
                  <button
                    type="button"
                    onClick={() => setIsAvatarPickerOpen(prev => !prev)}
                    aria-expanded={isAvatarPickerOpen}
                    aria-label="Cambiar avatar"
                    title="Cambiar avatar"
                    className="absolute bottom-0 right-0 bg-slate-800 text-white p-2 rounded-full shadow hover:bg-slate-900 transition active:scale-95 cursor-pointer border-2 border-white min-w-[36px] min-h-[36px] flex items-center justify-center"
                  >
                    <Edit3 size={14} aria-hidden="true" />
                  </button>
                </div>

                {/* Dropdown de Avatares Gamificados */}
                {isAvatarPickerOpen && (
                  <div className="mt-3 p-3 bg-white rounded-2xl border border-slate-200 shadow-xl animate-in zoom-in-95 duration-200 z-20 max-w-xs" role="region" aria-label="Selector de avatar">
                    <p className="text-xs font-bold text-slate-600 mb-2 text-center">Elige tu Avatar Gamificado</p>
                    <div className="grid grid-cols-4 gap-2">
                      {AVATARS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={`Seleccionar avatar ${emoji}`}
                          aria-pressed={selectedAvatar === emoji}
                          onClick={() => {
                            setSelectedAvatar(emoji);
                            localStorage.setItem('dm_user_avatar', emoji);
                            setIsAvatarPickerOpen(false);
                          }}
                          className={`text-2xl p-2 rounded-xl hover:bg-blue-50 transition active:scale-90 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center ${
                            selectedAvatar === emoji ? 'bg-blue-100 border-2 border-blue-600' : 'bg-slate-50 border border-slate-200'
                          }`}
                        >
                          <span aria-hidden="true">{emoji}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Status Badge */}
              <div className="mb-3">
                {isRegistered ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <Check size={14} /> Estudiante Registrado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    Usuario Invitado
                  </span>
                )}
              </div>

              <h2 className="text-2xl font-bold text-slate-900 mb-1">
                {isRegistered && user?.email ? user.email : 'Usuario Invitado'}
              </h2>
              <p className="text-sm font-medium text-slate-500 mb-6">
                {isRegistered ? 'Cuenta sincronizada en la nube de Firebase.' : 'Guarda tu progreso antes de que se pierda.'}
              </p>

              {/* Mensajes de Alerta */}
              {error && (
                <div role="alert" aria-live="assertive" className="w-full max-w-md mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 text-left">
                  <AlertCircle size={16} className="shrink-0 text-rose-700" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
              {message && (
                <div role="status" aria-live="polite" className="w-full max-w-md mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 text-left">
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{message}</span>
                </div>
              )}

              {/* Formulario & Google Auth (Visible solo para Anónimos) */}
              {!isRegistered ? (
                <div className="w-full max-w-md space-y-5 mb-6">
                  {/* Botón de Google OAuth */}
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isLoading}
                    className="w-full bg-white hover:bg-slate-50 text-slate-700 font-bold py-3.5 px-6 rounded-2xl border border-slate-200 shadow-sm active:scale-[0.98] transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 text-sm"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Continuar con Google</span>
                  </button>

                  {/* Divisor estético O */}
                  <div className="relative flex items-center justify-center my-4">
                    <div className="border-t border-slate-200 w-full" />
                    <span className="bg-white px-3 text-xs font-semibold text-slate-400 uppercase tracking-wider absolute">
                      o con email
                    </span>
                  </div>

                  {/* Formulario clásico de Email/Contraseña */}
                  <form onSubmit={handleAuthSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="profile-auth-email" className="sr-only">Correo electrónico</label>
                      <div className="relative">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={18} aria-hidden="true" />
                        <input
                          id="profile-auth-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Correo electrónico"
                          required
                          className="w-full bg-slate-50 pl-12 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none text-slate-900 placeholder:text-slate-500 transition text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="profile-auth-password" className="sr-only">Contraseña</label>
                      <div className="relative">
                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={18} aria-hidden="true" />
                        <input
                          id="profile-auth-password"
                          type="password"
                          autoComplete={isLoginMode ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Contraseña"
                          required
                          className="w-full bg-slate-50 pl-12 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none text-slate-900 placeholder:text-slate-500 transition text-sm"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-6 rounded-2xl shadow-md hover:shadow-lg active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 text-sm"
                    >
                      <RefreshCw size={18} className={isLoading ? "animate-spin" : ""} />
                      <span>
                        {isLoading 
                          ? (isLoginMode ? "Iniciando sesión..." : "Vinculando...") 
                          : (isLoginMode ? "Iniciar Sesión" : "Vincular Cuenta / Guardar Progreso")
                        }
                      </span>
                    </button>

                    {/* Alternar Modo Iniciar Sesión vs Vincular Cuenta */}
                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsLoginMode(prev => !prev);
                          setError(null);
                          setMessage(null);
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline transition cursor-pointer"
                      >
                        {isLoginMode ? "¿No tienes cuenta? Guarda tu progreso" : "¿Ya tienes cuenta? Inicia sesión"}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                /* Acciones para Usuarios Registrados */
                <div className="w-full max-w-md flex flex-col sm:flex-row items-center gap-3 mb-6">
                  <button
                    onClick={handleSignOut}
                    disabled={isLoading}
                    className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-3 px-6 rounded-xl shadow transition flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-50"
                  >
                    <LogOut size={16} />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              )}

              {/* Portabilidad (RGPD Art. 20) y Eliminación Permanente (RGPD Art. 17) */}
              <div id="delete-account-section" className="w-full max-w-md flex flex-col items-center gap-3 pt-1">
                {isRegistered && (
                  <button
                    type="button"
                    onClick={handleExportUserData}
                    disabled={isLoading || isExportingData}
                    className="w-full min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                  >
                    {isExportingData ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
                    <span>{isExportingData ? 'Preparando archivo JSON...' : 'Descargar mis datos (JSON)'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDeleteUser}
                  disabled={isLoading}
                  className="min-h-[44px] px-3 py-2 text-rose-700 hover:text-rose-800 text-xs font-bold hover:underline transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Eliminar cuenta permanentemente</span>
                </button>
              </div>
            </section>

            {/* Zero-Trust Verified Full Access Card */}
            <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 shadow-xl text-white relative overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-6 border border-emerald-400/30">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-amber-400/15 rounded-full blur-xl pointer-events-none" />
              
              <div className="z-10 flex-1 text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-2 mb-3 flex-wrap">
                  <ShieldCheck className="text-emerald-400" size={26} />
                  <h3 className="text-xl sm:text-2xl font-bold text-white tracking-wide">DeutschMeister PRO A1–B1</h3>
                  <span className="bg-emerald-400 text-slate-950 font-black text-xs px-2.5 py-0.5 rounded-full uppercase tracking-wider">Verificado</span>
                </div>
                <ul className="space-y-2 font-medium text-sm text-slate-200">
                  <li className="flex items-center justify-center sm:justify-start gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>Acceso completo verificado sin candados ni monedas</span>
                  </li>
                  <li className="flex items-center justify-center sm:justify-start gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>Tutor IA Socrático, Roleplay y Repaso inteligente activo</span>
                  </li>
                  <li className="flex items-center justify-center sm:justify-start gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>Voz natural en alemán (0.75x / 0.85x / 1.0x) y Modo sin conexión</span>
                  </li>
                </ul>
              </div>

              <div className="z-10 flex flex-col items-center gap-2.5 w-full sm:w-auto">
                <div className="w-full sm:w-auto bg-emerald-400 text-slate-950 font-extrabold px-5 py-3 rounded-xl shadow-lg flex items-center justify-center gap-2 whitespace-nowrap text-sm">
                  ✓ Acceso Total Aprobado
                </div>
                <span className="text-slate-300 text-xs font-semibold">
                  Todos los módulos desbloqueados
                </span>
              </div>
            </section>

            {/* Mi Ruta y Diagnóstico CEFR (v3.1) */}
            <section className="bg-white rounded-3xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100">
                    <Compass size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">Mi Ruta y Diagnóstico CEFR</h3>
                    <p className="text-xs text-slate-500">
                      Adapta el orden sugerido de tu inicio (todas las clases siguen 100 % abiertas).
                    </p>
                  </div>
                </div>
                {learningProfile?.recommendedLevel && (
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    Diagnóstico: {learningProfile.diagnosticScore ?? 0}/5 → {learningProfile.recommendedLevel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Nivel prioritario
                  </span>
                  <div className="flex gap-1.5">
                    {['A1', 'A2', 'B1'].map((lvl) => {
                      const active = learningProfile?.startingLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          aria-pressed={active}
                          onClick={async () => {
                            const updated = await saveLearningProfile({
                              startingLevel: lvl,
                              onboardingCompleted: true,
                              skipped: false,
                            });
                            setLearningProfile(updated);
                          }}
                          className={`flex-1 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {lvl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-learning-goal" className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Objetivo principal
                  </label>
                  <select
                    id="profile-learning-goal"
                    value={learningProfile?.goal || 'complete'}
                    onChange={async (e) => {
                      const updated = await saveLearningProfile({
                        goal: e.target.value,
                        onboardingCompleted: true,
                        skipped: false,
                      });
                      setLearningProfile(updated);
                    }}
                    className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-slate-50 border border-slate-200 text-slate-800"
                  >
                    <option value="complete">Dominio completo A1→B1</option>
                    <option value="work_daily">Trabajo y trámites DTZ</option>
                    <option value="exam">Aprobar Goethe / DTZ</option>
                    <option value="handsfree">Estudio al volante (Fahrmodus)</option>
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Método de Inicio
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'official_cefr', label: 'Plan Estructurado A1–B1' },
                      { id: 'skill_pyramid', label: 'Pirámide 5 Habilidades' },
                    ].map((opt) => {
                      const active = learningMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={async () => {
                            const updated = await saveLearningMethod(opt.id);
                            setLearningMethod(updated);
                          }}
                          className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-black border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {typeof onOpenOnboarding === 'function' && (
                  <button
                    type="button"
                    onClick={() => onOpenOnboarding()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-black rounded-xl border border-amber-300 transition cursor-pointer"
                  >
                    <Sparkles size={15} />
                    <span>Repetir diagnóstico rápido (5 preguntas)</span>
                  </button>
                )}
                {typeof onOpenPyramidDiagnostic === 'function' && (
                  <button
                    type="button"
                    onClick={() => onOpenPyramidDiagnostic()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 text-xs font-black rounded-xl border border-indigo-200 transition cursor-pointer"
                  >
                    <Compass size={15} />
                    <span>Repetir diagnóstico Pirámide (5 habilidades)</span>
                  </button>
                )}
              </div>
            </section>

            {/* Panel de Administración Zero-Trust (Exclusivo role === 'admin') */}
            {isAdminUser && (
              <div id="admin-access-panel" ref={adminSectionRef} className="scroll-mt-24">
                <AdminAccessPanel user={user} isAdmin={isAdminUser} />
              </div>
            )}

            {/* Aislamiento y Reseteo Limpio (Exclusivo entorno local de desarrollo) */}
            {import.meta.env.DEV && (
              <section
                id="dev-telemetry-isolation-panel"
                className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-amber-950">
                      Control de desarrollo local
                    </h3>
                    <p className="text-xs text-amber-800">
                      Estado esquema v{telemetryMeta.telemetryVersion}
                      {telemetryMeta.telemetryResetAt > 0
                        ? ` · Reiniciado el ${new Date(telemetryMeta.telemetryResetAt).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-black px-2.5 py-1 rounded-full border ${
                      devPaused
                        ? 'bg-amber-200 text-amber-950 border-amber-400'
                        : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    }`}
                  >
                    {devPaused ? 'Registro pausado' : 'Registro activo'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = setTelemetryRecordingPaused(!devPaused);
                      setDevPaused(next);
                      setDevResetStatus(
                        next
                          ? 'Métricas en pausa en este navegador: tus pruebas locales no se subirán a la nube.'
                          : 'Registro reactivado en este navegador.'
                      );
                    }}
                    className={`flex-1 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                      devPaused
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800'
                        : 'bg-white hover:bg-amber-100 text-amber-950 border-amber-300'
                    }`}
                  >
                    {devPaused ? 'Reanudar métricas de prueba' : 'Pausar métricas en desarrollo'}
                  </button>

                  {!devResetConfirmOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDevResetConfirmOpen(true);
                        setDevResetStatus(null);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer"
                    >
                      Reiniciar mis métricas a cero
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={devResetBusy}
                        onClick={async () => {
                          setDevResetBusy(true);
                          try {
                            const res = await resetDevTelemetryClean(user?.uid);
                            setDevResetConfirmOpen(false);
                            setTelemetryMeta(getTelemetryMetadataSync());
                            setDevResetStatus(
                              res?.ok
                                ? 'Métricas reiniciadas limpiamente a v2 en este navegador y en la nube. Tu perfil inicial y tarjetas guardadas se conservaron.'
                                : `Reinicio local aplicado (${res?.cloudError || res?.reason || 'pendiente de sincronización'}).`
                            );
                          } finally {
                            setDevResetBusy(false);
                          }
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white transition cursor-pointer"
                      >
                        {devResetBusy ? 'Reiniciando...' : 'Confirmar reinicio'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDevResetConfirmOpen(false)}
                        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 text-slate-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>

                {devResetStatus && (
                  <p className="text-xs font-semibold text-amber-950 bg-white/80 border border-amber-200 rounded-xl px-3 py-2">
                    {devResetStatus}
                  </p>
                )}
              </section>
            )}
          </div>

          {/* Right Column: Stats & Settings */}
          <div className="col-span-1 lg:col-span-5 space-y-6">
            
            {/* Gamification Grid (3 balanced cards) */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col items-center text-center justify-between min-h-[145px]">
                <span className="text-3xl mb-1" aria-hidden="true">🔥</span>
                <div>
                  <p className="text-lg font-bold text-slate-900">{streak} {streak === 1 ? 'Día' : 'Días'}</p>
                  <p className="text-xs font-medium text-slate-600">Racha Diaria</p>
                </div>
                <div className="w-full mt-2">
                  <div className="flex justify-between items-center text-[10px] text-slate-600 font-semibold mb-1.5">
                    <span>Hoy: {streakSummary?.todayActions || 0}/{streakSummary?.dailyTarget || 5}</span>
                    <span className={streak > 0 ? "text-amber-700 font-bold" : "text-slate-600"}>
                      {streak > 0 ? "¡Activa!" : "Comienza hoy"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    {(streakSummary?.weekDays || []).map((wd) => (
                      <span
                        key={wd.key}
                        className={`w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center border ${
                          wd.active
                            ? 'bg-amber-400 border-amber-500 text-slate-950'
                            : wd.isToday
                              ? 'bg-amber-50 border-amber-300 text-amber-700'
                              : 'bg-slate-100 border-slate-200 text-slate-400'
                        }`}
                      >
                        {wd.key}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col items-center text-center justify-between min-h-[145px]">
                <span className="text-3xl mb-1">🗂️</span>
                <div>
                  <p className="text-lg font-bold text-slate-900">{effectiveMasteredCount}/{resolvedTotalCardsCount}</p>
                  <p className="text-xs font-medium text-slate-500">Vocabulario Dominado</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">{effectiveStudiedCount} vistas en estudio</p>
                </div>
                <div className="w-full mt-2">
                  <div className="flex justify-between items-center text-[10px] text-slate-400 font-semibold mb-1">
                    <span>Dominado</span>
                    <span>{progressPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-indigo-500 to-blue-600 rounded-full transition-all duration-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col items-center text-center justify-between min-h-[145px]">
                <span className="text-3xl mb-1">🏆</span>
                <div>
                  <div className="flex items-center justify-center gap-1.5">
                    <p className="text-lg font-bold text-slate-900">A1–B1</p>
                    <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-md">
                      {completedModulesCount}/{totalGoetheModules}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-500">Preparación Goethe</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Clases ≥70 % · Simulacros ≥60 %</p>
                </div>
                <div className="w-full mt-2">
                  <div className="flex justify-between items-center text-[10px] text-slate-400 font-semibold mb-1">
                    <span>Aprobados</span>
                    <span>{goethePercent}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 rounded-full transition-all duration-500"
                      style={{ width: `${goethePercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Desglose de 4 Habilidades A1–B1 & Repaso Inteligente */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  📊 Desglose de 4 Habilidades A1–B1
                </h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                    Meta {skillProgress?.activeLevel || 'A1'}
                  </span>
                  <span className="text-xs font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                    Media {skillProgress?.overallA1Percent || 0}%
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {[
                  { item: skillProgress?.speaking, icon: Mic, bar: 'bg-emerald-500', desc: 'Voz en vivo y simulador oral' },
                  { item: skillProgress?.listening, icon: Headphones, bar: 'bg-sky-500', desc: 'Audios con test y conducción' },
                  { item: skillProgress?.writing, icon: PenTool, bar: 'bg-indigo-500', desc: 'Redacción, ejercicios y respuestas' },
                  { item: skillProgress?.reading, icon: BookOpen, bar: 'bg-amber-500', desc: 'Lecturas, exámenes y clases aprobadas' },
                ].map(({ item, icon: SkillIcon, bar, desc }) => {
                  const pct = item?.percent || 0;
                  const validEvents = item?.validEvents || 0;
                  const targetVolume = item?.targetVolume || 50;
                  const avgAccuracyPct = item?.avgAccuracyPct || 0;
                  return (
                    <div key={item?.id || desc} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <SkillIcon size={14} className="text-slate-600 shrink-0" />
                          <span className="font-bold text-slate-800">{item?.label}</span>
                          <span className="text-[11px] text-slate-400 truncate hidden sm:inline">· {desc}</span>
                        </div>
                        <span className="font-extrabold text-slate-700 shrink-0">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-500 ${bar}`} style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium">
                        {validEvents}/{targetVolume} actividades válidas · Precisión {avgAccuracyPct}%
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                  <BookMarked size={15} className="text-indigo-600" />
                  <span>Repaso Inteligente Conversacional:</span>
                </span>
                <span className="text-slate-600 font-semibold">
                  {srsStats?.total || 0} tarjetas · <strong className="text-emerald-700">{srsStats?.dueNow || 0} por repasar</strong>
                </span>
              </div>
            </section>
 
            {/* PWA Native Installation Banner */}
            {showWebInstallCard && (
              <section className="bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 rounded-2xl p-4 sm:p-5 text-white shadow-lg border border-emerald-400/30 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-white/20 text-white shrink-0">
                    <Download size={24} className="text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-sm sm:text-base flex items-center gap-1.5">
                      📲 Instalar DeutschMeister PRO
                    </h3>
                    <p className="text-xs text-emerald-100 mt-0.5">
                      Instala la aplicación en tu pantalla de inicio para una experiencia nativa rápida y a pantalla completa.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="px-5 py-2.5 bg-white hover:bg-emerald-50 text-emerald-950 font-black text-xs rounded-xl shadow-md transition active:scale-95 whitespace-nowrap cursor-pointer self-stretch sm:self-auto shrink-0"
                >
                  Instalar App
                </button>
              </section>
            )}

            {/* Tarjeta de Velocidad de Pronunciación (0.75x Phase Vocoder / 1.0x Natural) */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                    <Volume2 size={22} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                      Velocidad de Pronunciación
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ajusta la velocidad de la voz en alemán en toda la app sin distorsión ni saltos metálicos.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTestVoice}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer self-stretch sm:self-auto shrink-0 ${
                    isTestingVoice
                      ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {isTestingVoice ? (
                    <>
                      <Square size={13} className="fill-current" />
                      <span>Detener</span>
                    </>
                  ) : (
                    <>
                      <Volume2 size={14} />
                      <span>Probar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
                {[
                  { value: 0.75, label: '0.75x', sub: 'Lenta' },
                  { value: 0.85, label: '0.85x', sub: 'Didáctica' },
                  { value: 1.0, label: '1.0x', sub: 'Natural' }
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectVoiceSpeed(opt.value)}
                    className={`px-2.5 sm:px-3 py-2.5 rounded-lg text-left transition cursor-pointer flex flex-col ${
                      voiceSpeed === opt.value
                        ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-200'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <span className="text-sm font-extrabold leading-tight">{opt.label}</span>
                    <span className="text-[11px] font-medium opacity-85 mt-0.5">
                      {opt.sub}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Tarjeta de Utilidades: Sincronización Masiva de Medios de la Nube */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
                    <CloudDownload size={24} className={isSyncingMedia ? "animate-bounce text-indigo-600" : ""} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base flex items-center gap-1.5">
                      🔄 Actualizar Medios de la Nube
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Descarga y guarda en tu teléfono todas las ilustraciones, videos, audios de pronunciación y cuentos IA por capítulo para estudiar al instante sin internet.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSyncMedia}
                  disabled={isSyncingMedia}
                  className="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer self-stretch sm:self-auto shrink-0"
                >
                  {isSyncingMedia ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Sincronizando...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw size={15} />
                      <span>Sincronizar Ahora</span>
                    </>
                  )}
                </button>
              </div>

              {/* Contadores de Disponibilidad Offline en Memoria */}
              <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2 p-2.5 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
                  <span className="text-base shrink-0" aria-hidden="true">🖼️</span>
                  <div>
                    <span className="font-bold text-slate-700 block">Ilustraciones y Videos:</span>
                    <span className="text-slate-600 text-[11px] font-medium">
                      <strong className="text-indigo-700 font-bold">{offlineStats.visualsCached}</strong> en memoria
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
                  <span className="text-base shrink-0" aria-hidden="true">🎙️</span>
                  <div>
                    <span className="font-bold text-slate-700 block">Audios (Vocab. y Cuentos):</span>
                    <span className="text-slate-600 text-[11px] font-medium">
                      <strong className="text-emerald-700 font-bold">{offlineStats.audiosCached}</strong> en memoria
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
                  <span className="text-base shrink-0">📖</span>
                  <div>
                    <span className="font-bold text-slate-700 block">Cuentos IA (Capítulos):</span>
                    <span className="text-slate-500 text-[11px] font-medium">
                      <strong className="text-purple-600 font-bold">{offlineStats.storiesCached}</strong> en memoria
                    </span>
                  </div>
                </div>
              </div>

              {/* Estado y Barra de Progreso Dinámica */}
              {isSyncingMedia && mediaSyncProgress && (
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <div className="flex justify-between items-center text-xs font-semibold text-slate-600 mb-1.5">
                    <span className="flex items-center gap-1.5 text-indigo-600">
                      <Loader2 size={13} className="animate-spin" />
                      {mediaSyncProgress.phase === "fetching_catalog" && "Consultando catálogo en la nube..."}
                      {mediaSyncProgress.phase === "syncing_visuals" && `Guardando ilustraciones y videos (${mediaSyncProgress.visualsSynced || mediaSyncProgress.current} / ${mediaSyncProgress.totalVisuals || mediaSyncProgress.total})...`}
                      {mediaSyncProgress.phase === "syncing_audios" && `Descargando audios al teléfono (${mediaSyncProgress.audiosSynced || mediaSyncProgress.current} / ${mediaSyncProgress.totalAudios || mediaSyncProgress.total})...`}
                      {mediaSyncProgress.phase === "syncing_stories" && `Guardando cuentos por capítulo (${mediaSyncProgress.storiesSynced || mediaSyncProgress.current} / ${mediaSyncProgress.totalStories || mediaSyncProgress.total})...`}
                      {!["fetching_catalog", "syncing_visuals", "syncing_audios", "syncing_stories"].includes(mediaSyncProgress.phase) && `Sincronizando ${mediaSyncProgress.current} de ${mediaSyncProgress.total}...`}
                    </span>
                    <span>{Math.round((mediaSyncProgress.current / (mediaSyncProgress.total || 1)) * 100)}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.round((mediaSyncProgress.current / (mediaSyncProgress.total || 1)) * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Mensaje de éxito al completar */}
              {syncSuccessMessage && !isSyncingMedia && (
                <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200/60 rounded-xl flex items-center gap-2 text-emerald-800 text-xs font-medium animate-in fade-in">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>{syncSuccessMessage}</span>
                </div>
              )}

              {/* Marca de tiempo de última sincronización */}
              <div className="mt-3 pt-2 border-t border-slate-50 flex items-center justify-between text-[11px] text-slate-400 font-medium">
                <span>Estado de almacenamiento local:</span>
                <span>
                  {lastMediaSync 
                    ? `Última sincronización: ${new Date(lastMediaSync).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`
                    : 'Sin sincronización previa'}
                </span>
              </div>
            </section>

            {/* Legal, Privacidad & Transparencia IA */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="w-full min-h-[44px] flex items-center justify-between p-4 border-b border-slate-100 hover:bg-slate-50 transition group cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <ShieldCheck size={18} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-800 group-hover:text-blue-700 transition">Política de Privacidad</span>
                </div>
                <ExternalLink size={16} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setLegalModalTab('terms')}
                className="w-full min-h-[44px] flex items-center justify-between p-4 border-b border-slate-100 hover:bg-slate-50 transition group cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <FileText size={18} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-800 group-hover:text-blue-700 transition">Términos de Uso</span>
                </div>
                <ExternalLink size={16} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setLegalModalTab('impressum')}
                className="w-full min-h-[44px] flex items-center justify-between p-4 border-b border-slate-100 hover:bg-slate-50 transition group cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <Building2 size={18} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-800 group-hover:text-blue-700 transition">Aviso Legal (Impressum)</span>
                </div>
                <ExternalLink size={16} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setLegalModalTab('ai')}
                className="w-full min-h-[44px] flex items-center justify-between p-4 hover:bg-slate-50 transition group cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <Bot size={18} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-800 group-hover:text-blue-700 transition">Transparencia IA y No Afiliación</span>
                </div>
                <ExternalLink size={16} className="text-slate-600 group-hover:text-blue-700 transition" aria-hidden="true" />
              </button>
            </section>
            <p className="text-center text-xs text-slate-600 leading-relaxed px-2">
              Aplicación educativa independiente sin afiliación con Goethe-Institut, telc ni BAMF. Sin cobros ni anuncios.
            </p>
            <div className="text-center pt-1 text-xs text-slate-600 font-medium">
              DeutschMeister PRO A1–B1 • Versión {APP_VERSION}
            </div>
          </div>

        </div>
      </main>

      {/* Modal con instrucciones para iOS Safari / Instalación manual */}
      <InstallInstructionsModal 
        isOpen={showInstructionsModal} 
        onClose={() => setShowInstructionsModal(false)}
      />
      <LegalDocumentModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
      />
      <DeleteAccountDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        user={user}
        auth={auth}
        onDeleted={() => setMessage('Tu cuenta y tus datos han sido eliminados permanentemente.')}
      />
    </div>
  );
};

export default Profile;

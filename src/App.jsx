import { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { ArrowLeft, User, Search, BookOpen, Car, Home, List, LayoutGrid, Gamepad2, GraduationCap, MessageCircle, Bot, ImagePlus, Volume2, X, Loader2, Star as Sparkles, ChevronRight, PlayCircle, Mic, Headphones, Menu, Filter, Download, Compass, Layers, HelpCircle, ShieldCheck, Mail, FileText, Trophy, Link2, GitBranch } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { App as CapacitorApp } from '@capacitor/app';
import localforage from 'localforage';
import PresentationVocabCard from './components/PresentationVocabCard';
import AuthAccessGate from './components/AuthAccessGate';
import { auth, db, functions, appId } from './config/firebase';
import { getCachedAccessDecision, setCachedAccessDecision, isOfflineOrTransientNetworkError, signOutUnified, processAuthRedirectResult, getPendingLegalConsentVersion } from './services/authService';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useAccessibleModal } from './hooks/useAccessibleModal';
import { chapters, goetheModules, studyPlanModules } from './data/chapters';
import {
  compressImageBase64 as compressImage,
  getSafeId,
  countUniqueVocabularyCards,
  recordSkillEvidence,
  getStudiedCardsCount,
  getStudiedCardIds,
  getStudiedCardIdsSync,
  getMasteredCardsCount,
  getMasteredCardsCountSync,
  getCompletedModuleIds,
  getCompletedModuleIdsSync,
  getLearningProfile,
  getLearningProfileSync,
  saveLearningProfile,
  getLearningMethod,
  getLearningMethodSync,
  saveLearningMethod,
  getSkillPyramidState,
  getSkillPyramidStateSync,
  saveSkillPyramidState,
  getOralImmersionState,
  getOralImmersionStateSync,
  getStreakSummary,
  getStreakSummarySync,
  getSkillProgressSummary,
  getSkillProgressSummarySync,
  syncPedagogyProgressFromCloud,
  resetLocalUserCaches,
  splitGermanTitle,
  splitParentheticalText,
} from './utils/helpers';
import { isValidGermanWritingInput } from './utils/realTelemetryEngine';
import {
  syncSrsDeckFromCloud,
  getSrsStats,
  getSrsStatsSync,
  getSrsGrammarErrorSummary,
  getSrsGrammarErrorSummarySync,
  resetSrsLocalCache,
} from './services/srsBridgeService';
import {
  computePyramidMetrics,
  computeGrammarBridgeRecommendations,
  validateAndAdvanceSkillStep,
  classifyWordVocabularyTier,
  getTechnicalSpecialtyById,
} from './utils/skillPyramidEngine';
import { resolveCallScenarioIdForRealMission } from './data/callImmersionMissions';
import { playGermanAudio, stopCurrentAudio } from './services/aiAudioService';
import { readSseJsonStream } from './utils/sseStreamReader';
import { API_ENDPOINTS } from './config/apiEndpoints';
import { mediaBlobStore, CHAPTER_STORIES_CACHE_KEY } from './services/syncMediaService';
import { clearPresentationPdfCache } from './services/presentationPdfService';

import HomeDashboard from './components/HomeDashboard';
import BottomNavBar from './components/BottomNavBar';
import InstallInstructionsModal from './components/InstallInstructionsModal';
import { HOME_DESKTOP_ACTION_IDS } from './data/homeDesktopCatalog';
import { subscribeToAndroidAutoCommands } from './services/androidAutoBridge';

const Profile = lazy(() => import('./components/Profile'));
const GlobalSearchView = lazy(() => import('./components/GlobalSearchView'));
const MyRouteView = lazy(() => import('./components/MyRouteView'));
const HomeSubcategorySheet = lazy(() => import('./components/HomeSubcategorySheet'));
const DrivingMode = lazy(() => import('./components/DrivingMode'));
const StoryModal = lazy(() => import('./components/StoryModal'));
const OnboardingModal = lazy(() => import('./components/OnboardingModal'));
const PyramidDiagnosticModal = lazy(() => import('./components/PyramidDiagnosticModal'));
const VerbPrepositionTrainer = lazy(() => import('./components/VerbPrepositionTrainer'));
const SyntaxTransformLab = lazy(() => import('./components/SyntaxTransformLab'));
const ReadingComprehension = lazy(() => import('./components/ReadingComprehension'));
const PresentationViewer = lazy(() => import('./components/PresentationViewer'));
const SecurePdfViewerModal = lazy(() => import('./components/SecurePdfViewerModal'));
const DynamicQuiz = lazy(() => import('./components/DynamicQuiz'));
const RoleplaySimulator = lazy(() => import('./components/RoleplaySimulator'));
const TutorChat = lazy(() => import('./components/TutorChat'));
const MicroPodcastPlayer = lazy(() => import('./components/MicroPodcastPlayer'));
const PhraseDialogueTrainer = lazy(() => import('./components/PhraseDialogueTrainer'));
const TranscriptionPad = lazy(() => import('./components/TranscriptionPad'));
const ShadowingTrainer = lazy(() => import('./components/ShadowingTrainer'));
const SerializedBookReader = lazy(() => import('./components/SerializedBookReader'));
const RealWorldMissionsPanel = lazy(() => import('./components/RealWorldMissionsPanel'));
const EmailSimulator = lazy(() => import('./components/EmailSimulator'));
const HelpCenterModal = lazy(() => import('./components/HelpCenterModal'));
const WelcomeTourModal = lazy(() => import('./components/WelcomeTourModal'));

// --- CONFIGURACIÓN API & FIREBASE ---
// Se removió el apiKey local, ahora se usan Firebase Functions.

const LAST_ACTIVITY_STORAGE_KEY = 'dm_last_activity';
const WELCOME_TOUR_STORAGE_KEY = 'dm_welcome_tour_v1_seen';
const IMMERSIVE_VIEWS = [
  'presentation',
  'studyPlan',
  'driving',
  'quiz',
  'roleplay',
  'call',
  'reading',
  'podcast',
  'phrase',
  'transcription',
  'serialized_book',
  'long_essay',
  'shadowing',
  'real_missions',
  'verb_prep_lab',
  'syntax_lab',
];

const sanitizeUnlockedCardsForStorage = (cardsMap) => {
  if (!cardsMap || typeof cardsMap !== 'object') return {};
  const sanitized = {};
  for (const [key, entry] of Object.entries(cardsMap)) {
    if (!entry || typeof entry !== 'object') continue;
    const rawUrl = typeof entry.imageUrl === 'string' ? entry.imageUrl : null;
    const safeUrl = rawUrl && !rawUrl.startsWith('data:') && rawUrl.length <= 2048 ? rawUrl : null;
    sanitized[key] = { ...entry, imageUrl: safeUrl };
  }
  return sanitized;
};

const readSavedLastActivity = () => {
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.type || parsed.id === undefined || parsed.id === null) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export default function App() {
  const totalUniqueCardsCount = useMemo(
    () => countUniqueVocabularyCards(chapters),
    []
  );
  const [activeChapterId, setActiveChapterId] = useState(chapters[0].id);
  const [activePresentationId, setActivePresentationId] = useState(null);
  const [activeStudyPlanId, setActiveStudyPlanId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todas");
  const [revealedCards, setRevealedCards] = useState({});
  const [viewMode, setViewMode] = useState("flashcards");
  const [pendingAutoCommand, setPendingAutoCommand] = useState(null);
  const [isHomeOpen, setIsHomeOpen] = useState(true);
  const [lastActivity, setLastActivity] = useState(() => readSavedLastActivity());
  const [quizInitialScope, setQuizInitialScope] = useState('chapter');
  const [tutorNotice, setTutorNotice] = useState(null);
  const [tutorInitialMode, setTutorInitialMode] = useState('tutor');
  const [phaseBannerNotice, setPhaseBannerNotice] = useState(null);
  const [learningMethod, setLearningMethod] = useState(() => getLearningMethodSync());
  const [skillPyramidState, setSkillPyramidState] = useState(() => getSkillPyramidStateSync());
  const [srsGrammarErrorSummary, setSrsGrammarErrorSummary] = useState(() =>
    getSrsGrammarErrorSummarySync()
  );
  const [isPyramidDiagnosticOpen, setIsPyramidDiagnosticOpen] = useState(false);
  const [vocabTierFilter, setVocabTierFilter] = useState(null);
  const [podcastLaunchPreset, setPodcastLaunchPreset] = useState({ subtitleMode: 'full', speed: null });
  const [serializedBookLength, setSerializedBookLength] = useState('short');
  const [shadowingInitialTab, setShadowingInitialTab] = useState('shadowing');
  const returnToHomeRef = useRef(false);
  const isChatLoadingRef = useRef(false);
  const chatAbortRef = useRef(null);
  const storyAbortRef = useRef(null);
  const prevUidRef = useRef(null);
  const onboardingDismissedThisSessionRef = useRef(false);
  const welcomeTourCheckedRef = useRef(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isWelcomeTourOpen, setIsWelcomeTourOpen] = useState(false);
  const [hasLoadedLearningProfile, setHasLoadedLearningProfile] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isTablasOpen, setIsTablasOpen] = useState(false);
  const [isPlanOpen, setIsPlanOpen] = useState(false);
  const [profileInitialSection, setProfileInitialSection] = useState(null);
  const [activeSubcategorySheet, setActiveSubcategorySheet] = useState(null);
  const [myRouteExplorerPreset, setMyRouteExplorerPreset] = useState({ tab: 'chapters', nonce: 0 });
  const [helpCenterState, setHelpCenterState] = useState({ isOpen: false, tab: 'start', topicId: null });
  const [openDrawerZones, setOpenDrawerZones] = useState({
    home: true,
    classes: true,
    practice: false,
    exams: false,
    helpProfile: true,
  });

  const toggleDrawerZone = (zoneKey) => {
    setOpenDrawerZones((prev) => ({ ...prev, [zoneKey]: !prev[zoneKey] }));
  };

  const openHelpCenter = useCallback((tab = 'start', topicId = null) => {
    setIsMenuOpen(false);
    setHelpCenterState({ isOpen: true, tab, topicId });
  }, [setHelpCenterState]);

  const recordLastActivity = (activity) => {
    if (!activity?.type || activity?.id === undefined || activity?.id === null) return;
    const next = {
      type: activity.type,
      id: activity.id,
      title: activity.title || '',
      emoji: activity.emoji || '',
      updatedAt: new Date().toISOString()
    };
    setLastActivity(next);
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorar errores de cuota o modo privado al persistir actividad reciente
    }
  };

  const handleGoHome = () => {
    returnToHomeRef.current = false;
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setVocabTierFilter(null);
    setProfileInitialSection(null);
    setActiveSubcategorySheet(null);
    setQuizInitialScope('chapter');
    setSearchTerm("");
    setViewMode("flashcards");
    setIsHomeOpen(true);
    setIsMenuOpen(false);
  };

  const handleExitToOrigin = useCallback(() => {
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setVocabTierFilter(null);
    setProfileInitialSection(null);
    setQuizInitialScope('chapter');
    setViewMode("flashcards");
    if (returnToHomeRef.current) {
      returnToHomeRef.current = false;
      setIsHomeOpen(true);
    }
  }, []);

  const handleOpenChapter = (chapterId, mode = 'flashcards') => {
    const target = chapters.find((c) => Number(c.id) === Number(chapterId)) || chapters[0];
    if (!target) return;
    if (isHomeOpen) returnToHomeRef.current = true;
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setVocabTierFilter(null);
    setSearchTerm("");
    setActiveChapterId(target.id);
    setSelectedCategory("Todas");
    setViewMode(mode === 'table' ? 'table' : 'flashcards');
    setIsHomeOpen(false);
    setIsMenuOpen(false);
    recordLastActivity({
      type: 'chapter',
      id: target.id,
      title: target.title,
      emoji: target.emoji || '📘'
    });
  };

  const handleOpenStudyPlan = (moduleId) => {
    const target = studyPlanModules.find((m) => m.id === moduleId);
    if (!target) return;
    if (isHomeOpen) returnToHomeRef.current = true;
    setActivePresentationId(null);
    setSearchTerm("");
    setActiveStudyPlanId(target.id);
    setViewMode('studyPlan');
    setIsHomeOpen(false);
    setIsMenuOpen(false);
    recordLastActivity({
      type: 'studyPlan',
      id: target.id,
      title: target.title,
      emoji: '🎓'
    });
  };

  const handleOpenGoetheModule = (moduleId) => {
    const target = goetheModules.find((g) => g.id === moduleId);
    if (!target) return;
    if (isHomeOpen) returnToHomeRef.current = true;
    setActiveStudyPlanId(null);
    setSearchTerm("");
    setActivePresentationId(target.id);
    setViewMode('presentation');
    setIsHomeOpen(false);
    setIsMenuOpen(false);
    recordLastActivity({
      type: 'goethe',
      id: target.id,
      title: target.title,
      emoji: '🏛️'
    });
  };

  const handleOpenSpecialView = (targetView, options = {}) => {
    setPhaseBannerNotice(null);
    setProfileInitialSection(targetView === 'profile' ? (options.section || null) : null);
    if (targetView === 'podcast' && !options.preservePodcastPreset) {
      setPodcastLaunchPreset({ subtitleMode: 'full', speed: null });
    }
    if (targetView === 'photo') {
      setTutorNotice(null);
      setTutorInitialMode('photo');
      setIsMenuOpen(false);
      setIsTutorOpen(true);
      recordLastActivity({
        type: 'special',
        id: 'photo',
        title: 'photo',
      });
      return;
    }

    if (isHomeOpen) returnToHomeRef.current = true;
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setQuizInitialScope(options.quizScope || 'chapter');
    if (targetView === 'call' || targetView === 'roleplay') {
      setRoleplayInitialScenarioId(options.scenarioId || null);
    } else {
      setRoleplayInitialScenarioId(null);
    }
    setIsHomeOpen(false);
    setIsMenuOpen(false);
    setViewMode(targetView);

    if (
      [
        'driving',
        'roleplay',
        'call',
        'phrase',
        'podcast',
        'reading',
        'quiz',
        'verb_prep_lab',
        'syntax_lab',
      ].includes(targetView)
    ) {
      recordLastActivity({
        type: 'special',
        id: targetView,
        title: targetView,
      });
    }
  };

  const handleOpenSearchView = () => {
    if (isHomeOpen) returnToHomeRef.current = true;
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setVocabTierFilter(null);
    setProfileInitialSection(null);
    setActiveSubcategorySheet(null);
    setIsMenuOpen(false);
    setIsHomeOpen(false);
    setViewMode('search');
  };

  const handleOpenTutorFromHome = () => {
    setTutorNotice(null);
    setTutorInitialMode('tutor');
    setIsMenuOpen(false);
    setIsTutorOpen(true);
  };

  const handleStartSrsReview = () => {
    handleOpenSpecialView('quiz', { quizScope: 'srs' });
  };

  const activeSubmodalBackHandlerRef = useRef(null);
  const registerSubmodalBackHandler = useCallback((fn) => {
    activeSubmodalBackHandlerRef.current = typeof fn === 'function' ? fn : null;
    return () => {
      if (activeSubmodalBackHandlerRef.current === fn) {
        activeSubmodalBackHandlerRef.current = null;
      }
    };
  }, []);

  const handleOpenRecommendedLab = (labId) => {
    setRoleplayInitialScenarioId(null);
    if (labId === 'accusative_shield') {
      handleOpenStudyPlan('sp_3');
      return;
    }
    if (labId === 'pincer_switch') {
      handleOpenStudyPlan('sp_4');
      return;
    }
    if (labId === 'verb_preposition') {
      handleOpenSpecialView('verb_prep_lab');
      return;
    }
    if (labId === 'syntax_transform') {
      handleOpenSpecialView('syntax_lab');
    }
  };

  const [studiedCardsCount, setStudiedCardsCount] = useState(0);
  const [masteredCardsCount, setMasteredCardsCount] = useState(() => getMasteredCardsCountSync());
  const [studiedCardIds, setStudiedCardIds] = useState(() => getStudiedCardIdsSync());
  const drivingCompletedCardsRef = useRef(0);
  const rewardedRealMissionsRef = useRef(new Set());
  const [completedModuleIds, setCompletedModuleIds] = useState(() => getCompletedModuleIdsSync());
  const [learningProfile, setLearningProfile] = useState(() => getLearningProfileSync());
  const [oralImmersionState, setOralImmersionState] = useState(() => getOralImmersionStateSync());
  const [roleplayInitialScenarioId, setRoleplayInitialScenarioId] = useState(null);
  const [streakSummary, setStreakSummary] = useState(() => getStreakSummarySync());
  const [skillProgress, setSkillProgress] = useState(() =>
    getSkillProgressSummarySync(0, totalUniqueCardsCount)
  );
  const [srsStats, setSrsStats] = useState(() => getSrsStatsSync());

  const handleSaveLearningProfile = useCallback(async (nextProfile) => {
    onboardingDismissedThisSessionRef.current = true;
    const saved = await saveLearningProfile(nextProfile);
    setLearningProfile(saved);
    setIsOnboardingOpen(false);
  }, [setLearningProfile]);

  const handleDismissOnboarding = useCallback(() => {
    onboardingDismissedThisSessionRef.current = true;
    setIsOnboardingOpen(false);
  }, []);

  const handleChangeLearningMethod = async (nextMethod) => {
    const savedMethod = await saveLearningMethod(nextMethod);
    setLearningMethod(savedMethod);
    if (
      savedMethod === 'skill_pyramid' &&
      !skillPyramidState?.diagnosticCompleted &&
      !skillPyramidState?.diagnosticSkipped
    ) {
      setIsPyramidDiagnosticOpen(true);
    }
  };

  const handleOpenMyRoute = async (options = {}) => {
    if (isHomeOpen) returnToHomeRef.current = true;
    setActivePresentationId(null);
    setActiveStudyPlanId(null);
    setVocabTierFilter(null);
    setProfileInitialSection(null);
    setActiveSubcategorySheet(null);
    setIsMenuOpen(false);
    setIsHomeOpen(false);
    setViewMode('my_route');
    if (options.explorerTab) {
      setMyRouteExplorerPreset((prev) => ({
        tab: options.explorerTab,
        nonce: prev.nonce + 1,
      }));
    }
    if (options.method) {
      await handleChangeLearningMethod(options.method);
    }
  };

  const handleBottomNavSelect = (tabId) => {
    setActiveSubcategorySheet(null);
    if (tabId === 'home') {
      handleGoHome();
      return;
    }
    if (tabId === 'search') {
      handleOpenSearchView();
      return;
    }
    if (tabId === 'my_route') {
      handleOpenMyRoute();
      return;
    }
    if (tabId === 'profile') {
      handleOpenSpecialView('profile');
    }
  };

  const handleChangePyramidSpecialty = async (specialtyId) => {
    const saved = await saveSkillPyramidState({ technicalSpecialty: specialtyId });
    setSkillPyramidState(saved);
  };

  const handleManualValidatePyramidStep = async (skillId, stepLevel) => {
    const nextState = validateAndAdvanceSkillStep(skillPyramidState, skillId, stepLevel);
    const saved = await saveSkillPyramidState(nextState);
    setSkillPyramidState(saved);
  };

  const handleCompletePyramidDiagnostic = async (nextState) => {
    const saved = await saveSkillPyramidState(nextState);
    setSkillPyramidState(saved);
    setIsPyramidDiagnosticOpen(false);
  };

  const handleSkipPyramidDiagnostic = async () => {
    const saved = await saveSkillPyramidState({
      diagnosticSkipped: true,
      diagnosticCompleted: false,
    });
    setSkillPyramidState(saved);
    setIsPyramidDiagnosticOpen(false);
  };

  const handleLaunchPyramidAction = (step) => {
    if (!step) return;
    if (step.actionType === 'flashcards_tier') {
      const tier = Number(step.preset?.tier || 1);
      const specialtyId = skillPyramidState?.technicalSpecialty || 'elektro_solar';
      const spec = getTechnicalSpecialtyById(specialtyId);
      const label =
        tier === 1
          ? 'Pirámide · Bloque 1 (Palabras esenciales)'
          : tier === 2
            ? 'Pirámide · Bloque 2 (Intermedio)'
            : `Pirámide · Especialidad (${spec.shortLabel})`;
      if (isHomeOpen) returnToHomeRef.current = true;
      setActivePresentationId(null);
      setActiveStudyPlanId(null);
      setSearchTerm('');
      setSelectedCategory('Todas');
      if (tier === 3 && spec.chapterIds?.[0]) {
        setActiveChapterId(spec.chapterIds[0]);
      }
      setVocabTierFilter({ tier, specialtyId, label });
      setViewMode('flashcards');
      setIsHomeOpen(false);
      setIsMenuOpen(false);
      setPhaseBannerNotice(null);
      return;
    }

    if (step.actionType === 'studyPlan') {
      handleOpenStudyPlan(step.targetId);
      return;
    }

    if (step.actionType === 'special') {
      if (step.targetId === 'podcast') {
        setPodcastLaunchPreset({
          subtitleMode: step.preset?.subtitleMode || 'full',
          speed: step.preset?.speed || null,
        });
        handleOpenSpecialView('podcast', { preservePodcastPreset: true });
        return;
      }
      handleOpenSpecialView(step.targetId);
      return;
    }

    if (step.actionType === 'pyramid_tool') {
      if (step.targetId === 'transcription') {
        handleOpenSpecialView('transcription');
        return;
      }
      if (step.targetId === 'serialized_book') {
        setSerializedBookLength(step.preset?.bookLength || 'short');
        handleOpenSpecialView('serialized_book');
        return;
      }
      if (step.targetId === 'long_essay') {
        handleOpenSpecialView('long_essay');
        return;
      }
      if (step.targetId === 'read_aloud') {
        setShadowingInitialTab('read_aloud');
        handleOpenSpecialView('shadowing');
        return;
      }
      if (step.targetId === 'shadowing') {
        setShadowingInitialTab('shadowing');
        handleOpenSpecialView('shadowing');
        return;
      }
      if (step.targetId === 'real_missions') {
        handleOpenSpecialView('real_missions');
      }
    }
  };

  const handleLogTranscriptionMinutes = async (payload = 1) => {
    const minutesAdded = typeof payload === 'object' ? Number(payload?.minutesAdded || 1) : Number(payload || 1);
    const accuracyPct = typeof payload === 'object' && Number.isFinite(Number(payload?.accuracyPct))
      ? Math.round(Number(payload.accuracyPct))
      : 75;
    const cur = Number(skillPyramidState?.transcriptionMinutes || 0);
    const saved = await saveSkillPyramidState({
      transcriptionMinutes: cur + Math.max(1, minutesAdded),
    });
    setSkillPyramidState(saved);
    recordSkillEvidence('writing', { accuracyPct, weight: 1, countDaily: true }).catch(() => {});
  };

  const handleSerializedEpisodeCompleted = async () => {
    const cur = Number(skillPyramidState?.serializedEpisodesRead || 0);
    const saved = await saveSkillPyramidState({
      serializedEpisodesRead: cur + 1,
    });
    setSkillPyramidState(saved);
  };

  const handleLongEssayEvaluated = async () => {
    const cur = Number(skillPyramidState?.longEssaysCompleted || 0);
    const saved = await saveSkillPyramidState({
      longEssaysCompleted: cur + 1,
    });
    setSkillPyramidState(saved);
  };

  const handleCompleteReadAloud = async (meta = {}) => {
    const cur = Number(skillPyramidState?.readAloudSessions || 0);
    const saved = await saveSkillPyramidState({
      readAloudSessions: cur + 1,
    });
    setSkillPyramidState(saved);
    const acc = Math.max(0, Math.min(100, Math.round(Number(meta?.accuracyPct) || 80)));
    recordSkillEvidence('speaking', { accuracyPct: acc, weight: 1, countDaily: true }).catch(() => {});
  };

  const handleCompleteShadowing = async () => {
    const cur = Number(skillPyramidState?.shadowingSessions || 0);
    const saved = await saveSkillPyramidState({
      shadowingSessions: cur + 1,
    });
    setSkillPyramidState(saved);
    recordSkillEvidence('speaking', { accuracyPct: 75, weight: 1, countDaily: true }).catch(() => {});
  };

  const handleToggleRealMission = async (missionId) => {
    if (!missionId) return;
    const prev = Array.isArray(skillPyramidState?.completedMissions)
      ? skillPyramidState.completedMissions
      : [];
    const exists = prev.includes(missionId);
    const nextList = exists
      ? prev.filter((id) => id !== missionId)
      : [...prev, missionId].slice(-50);
    const saved = await saveSkillPyramidState({
      completedMissions: nextList,
    });
    setSkillPyramidState(saved);
    if (!exists && !rewardedRealMissionsRef.current.has(missionId)) {
      rewardedRealMissionsRef.current.add(missionId);
      recordSkillEvidence('speaking', { accuracyPct: 85, weight: 1, countDaily: true }).catch(() => {});
    }
  };

  const pyramidMetrics = useMemo(
    () =>
      computePyramidMetrics({
        pyramidState: skillPyramidState,
        studiedCardIds,
        chapters,
        srsStats,
        skillPoints: {
          speaking: skillProgress?.speaking?.points || 0,
          listening: skillProgress?.listening?.points || 0,
          writing: skillProgress?.writing?.points || 0,
          reading: skillProgress?.reading?.points || 0,
        },
        completedModuleIds,
      }),
    [skillPyramidState, studiedCardIds, srsStats, skillProgress, completedModuleIds]
  );

  const grammarBridge = useMemo(
    () => computeGrammarBridgeRecommendations(srsGrammarErrorSummary),
    [srsGrammarErrorSummary]
  );

  const [storyState, setStoryState] = useState({
    isOpen: false,
    loading: false,
    de: "",
    es: "",
    titulo: "",
    activeSlot: 1,
    stories: [],
    chapterId: null
  });

  const closeStoryModal = useCallback(() => {
    storyAbortRef.current?.abort();
    stopCurrentAudio();
    setStoryState(prev => ({
      ...prev,
      isOpen: false,
      loading: false
    }));
  }, [setStoryState]);

  useEffect(() => {
    return () => {
      storyAbortRef.current?.abort();
      chatAbortRef.current?.abort();
    };
  }, []);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [activePdfPresentation, setActivePdfPresentation] = useState(null);
  const [user, setUser] = useState(null);
  const [accessStatus, setAccessStatus] = useState(() => (auth ? 'checking' : 'unauthenticated'));
  const [accessRole, setAccessRole] = useState('user');
  const [accessError, setAccessError] = useState(null);
  const authCheckSeqRef = useRef(0);
  const [cardImages, setCardImages] = useState({});
  const [loadingImages, setLoadingImages] = useState({});
  const blobUrlsRef = useRef(new Map());
  const fullscreenImageRef = useRef(null);
  const deferredRevokeUrlsRef = useRef(new Set());
  const drawerRef = useRef(null);
  const lightboxRef = useRef(null);

  useAccessibleModal(isMenuOpen, drawerRef, () => setIsMenuOpen(false));
  useAccessibleModal(Boolean(fullscreenImage), lightboxRef, () => setFullscreenImage(null));

  useEffect(() => {
    fullscreenImageRef.current = fullscreenImage;
    if (!fullscreenImage && deferredRevokeUrlsRef.current.size > 0) {
      for (const staleUrl of deferredRevokeUrlsRef.current) {
        URL.revokeObjectURL(staleUrl);
      }
      deferredRevokeUrlsRef.current.clear();
    }
  }, [fullscreenImage]);

  const registerBlobUrl = (key, blob) => {
    const nextUrl = URL.createObjectURL(blob);
    const prevUrl = blobUrlsRef.current.get(key);
    blobUrlsRef.current.set(key, nextUrl);
    if (prevUrl && prevUrl !== nextUrl) {
      const activeFullscreenUrl =
        typeof fullscreenImageRef.current === 'string'
          ? fullscreenImageRef.current
          : fullscreenImageRef.current?.url;
      if (prevUrl === activeFullscreenUrl) {
        deferredRevokeUrlsRef.current.add(prevUrl);
      } else {
        queueMicrotask(() => URL.revokeObjectURL(prevUrl));
      }
    }
    return nextUrl;
  };

  useEffect(() => {
    const urls = blobUrlsRef.current;
    const deferred = deferredRevokeUrlsRef.current;
    return () => {
      for (const url of urls.values()) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
      for (const url of deferred) {
        URL.revokeObjectURL(url);
      }
      deferred.clear();
    };
  }, []);

  const lazyLoadImage = async wordObj => {
    if (!wordObj || !wordObj.de) return;
    const safeId = getSafeId(wordObj.de).substring(0, 150);
    const slugId = wordObj.de.replace(/[\s/?!\\,.]+/g, '_').toLowerCase();
    if (cardImages[safeId] !== undefined || loadingImages[safeId]) return;
    setLoadingImages(prev => ({
      ...prev,
      [safeId]: true
    }));
    try {
      // 1. Nivel 1 (100% Offline 0 ms): Verificar si existe el Blob físico en mediaBlobStore
      const blobKey = `blob_${safeId}`;
      let localBlob = await mediaBlobStore.getItem(blobKey);
      if (!localBlob && slugId) {
        localBlob = await mediaBlobStore.getItem(`blob_${slugId}`);
      }
      if (localBlob instanceof Blob) {
        const localBlobUrl = registerBlobUrl(safeId, localBlob);
        setCardImages(prev => ({
          ...prev,
          [safeId]: localBlobUrl
        }));
        return;
      }

      // 2. Verificar URL guardada previamente en caché local
      const cached = await localforage.getItem(`img_${safeId}`) || (slugId ? await localforage.getItem(`img_${slugId}`) : null);
      if (cached) {
        setCardImages(prev => ({
          ...prev,
          [safeId]: cached
        }));
        return;
      }
      if (!db) return;
      
      let imageDocRef = doc(db, 'global_flashcards', slugId);
      let docSnap = await getDoc(imageDocRef);
      if (!docSnap.exists()) {
        imageDocRef = doc(db, 'global_flashcards', safeId);
        docSnap = await getDoc(imageDocRef);
      }

      let imageUrl = "";
      if (docSnap.exists()) {
        const d = docSnap.data();
        imageUrl = d.videoUrl || d.imageUrl || d.imageBase64;
      }
      if (imageUrl) {
        setCardImages(prev => ({
          ...prev,
          [safeId]: imageUrl
        }));
        await localforage.setItem(`img_${safeId}`, imageUrl);
      } else {
        setCardImages(prev => ({
          ...prev,
          [safeId]: null
        }));
      }
    } catch (err) {
      console.error(`Error lazy loading image for ${safeId}:`, err);
    } finally {
      setLoadingImages(prev => ({
        ...prev,
        [safeId]: false
      }));
    }
  };

  // Escucha el evento mediaSyncCompleted para refrescar el estado de cardImages en memoria
  useEffect(() => {
    const handleMediaSyncCompleted = async () => {
      try {
        const updatedImages = {};

        // 1. Cargar Blobs binarios offline desde mediaBlobStore
        const blobKeys = await mediaBlobStore.keys();
        for (const bKey of blobKeys) {
          if (bKey.startsWith('blob_')) {
            const sId = bKey.replace('blob_', '');
            const blob = await mediaBlobStore.getItem(bKey);
            if (blob instanceof Blob) {
              updatedImages[sId] = registerBlobUrl(sId, blob);
            }
          }
        }

        // 2. Complementar con URLs guardadas en localforage si no tienen Blob
        const keys = await localforage.keys();
        for (const key of keys) {
          if (key.startsWith('img_')) {
            const safeId = key.replace('img_', '');
            if (!updatedImages[safeId]) {
              const val = await localforage.getItem(key);
              if (val) {
                updatedImages[safeId] = val;
              }
            }
          }
        }
        setCardImages(prev => ({ ...prev, ...updatedImages }));
      } catch (err) {
        console.warn("[MediaSync Listener Error]:", err);
      }
    };

    window.addEventListener('mediaSyncCompleted', handleMediaSyncCompleted);
    return () => {
      window.removeEventListener('mediaSyncCompleted', handleMediaSyncCompleted);
    };
  }, []);

  // PWA: Detección y soporte compartido para instalación nativa en navegador
  const {
    canInstallPWA,
    showWebInstallCard,
    showInstallInstructionsModal,
    setShowInstallInstructionsModal,
    handleInstallApp,
  } = usePWAInstall();

  const [unlockedCards, setUnlockedCards] = useState(() => {
    try {
      const saved = localStorage.getItem('deutschmeister_unlocked');
      const parsed = saved ? JSON.parse(saved) : {};

      // MIGRACIÓN AUTOMÁTICA (SÍNCRONA)
      const hasReset = localStorage.getItem('global_regen_reset_v3');
      if (!hasReset) {
        if (parsed && typeof parsed === 'object') {
          for (const key in parsed) {
            if (parsed[key] && typeof parsed[key] === 'object') {
              parsed[key].regenerated = false;
            }
          }
        }
        localStorage.setItem('global_regen_reset_v3', 'true');
      }
      const sanitized = sanitizeUnlockedCardsForStorage(parsed);
      if (!hasReset && Object.keys(sanitized).length > 0) {
        localStorage.setItem('deutschmeister_unlocked', JSON.stringify(sanitized));
      }
      return sanitized;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (unlockedCards && typeof unlockedCards === 'object' && Object.keys(unlockedCards).length > 0) {
      try {
        localStorage.setItem(
          'deutschmeister_unlocked',
          JSON.stringify(sanitizeUnlockedCardsForStorage(unlockedCards))
        );
      } catch {
        // Ignorar errores de cuota al persistir tarjetas desbloqueadas
      }
    }
  }, [unlockedCards]);

  useEffect(() => {
    const refreshTelemetry = async (explicitStudiedCount) => {
      const curCount =
        typeof explicitStudiedCount === 'number'
          ? explicitStudiedCount
          : await getStudiedCardsCount();
      setStudiedCardsCount(curCount);
      const [
        nextMasteredCount,
        nextStreak,
        nextSkills,
        nextSrs,
        nextStudiedIds,
        nextCompletedIds,
        nextProfile,
        nextMethod,
        nextPyramid,
        nextOralImmersion,
        nextGrammarSummary,
      ] = await Promise.all([
        getMasteredCardsCount(),
        getStreakSummary(),
        getSkillProgressSummary(curCount, totalUniqueCardsCount),
        getSrsStats(),
        getStudiedCardIds(),
        getCompletedModuleIds(),
        getLearningProfile(),
        getLearningMethod(),
        getSkillPyramidState(),
        getOralImmersionState(),
        getSrsGrammarErrorSummary(),
      ]);
      setMasteredCardsCount(Number(nextMasteredCount) || 0);
      if (nextStreak) setStreakSummary(nextStreak);
      if (nextSkills) setSkillProgress(nextSkills);
      if (nextSrs) setSrsStats(nextSrs);
      if (Array.isArray(nextStudiedIds)) setStudiedCardIds(nextStudiedIds);
      if (Array.isArray(nextCompletedIds)) setCompletedModuleIds(nextCompletedIds);
      if (nextProfile) setLearningProfile(nextProfile);
      if (nextMethod) setLearningMethod(nextMethod);
      if (nextPyramid) setSkillPyramidState(nextPyramid);
      if (nextOralImmersion) setOralImmersionState(nextOralImmersion);
      if (nextGrammarSummary) setSrsGrammarErrorSummary(nextGrammarSummary);
    };
    const handleStudied = (e) => {
      refreshTelemetry(e?.detail?.count);
    };
    const handleLearningProfileUpdated = (e) => {
      if (e?.detail?.learningProfile) {
        setLearningProfile(e.detail.learningProfile);
      } else {
        refreshTelemetry();
      }
    };
    const handleLearningMethodUpdated = (e) => {
      if (e?.detail?.learningMethod) {
        setLearningMethod(e.detail.learningMethod);
      } else {
        refreshTelemetry();
      }
    };
    const handleSkillPyramidUpdated = (e) => {
      if (e?.detail?.skillPyramidState) {
        setSkillPyramidState(e.detail.skillPyramidState);
      } else {
        refreshTelemetry();
      }
    };
    const handleOralImmersionUpdated = (e) => {
      if (e?.detail?.oralImmersionState) {
        setOralImmersionState(e.detail.oralImmersionState);
      } else {
        refreshTelemetry();
      }
    };
    const handleGeneralTelemetry = () => {
      refreshTelemetry();
    };

    window.addEventListener('cardStudiedUpdated', handleStudied);
    window.addEventListener('cardsMasteredUpdated', handleGeneralTelemetry);
    window.addEventListener('studyActivityUpdated', handleGeneralTelemetry);
    window.addEventListener('moduleCompletedUpdated', handleGeneralTelemetry);
    window.addEventListener('skillActivityUpdated', handleGeneralTelemetry);
    window.addEventListener('skillProgressUpdated', handleGeneralTelemetry);
    window.addEventListener('srsDeckUpdated', handleGeneralTelemetry);
    window.addEventListener('learningProfileUpdated', handleLearningProfileUpdated);
    window.addEventListener('learningMethodUpdated', handleLearningMethodUpdated);
    window.addEventListener('skillPyramidUpdated', handleSkillPyramidUpdated);
    window.addEventListener('oralImmersionUpdated', handleOralImmersionUpdated);
    refreshTelemetry();

    return () => {
      window.removeEventListener('cardStudiedUpdated', handleStudied);
      window.removeEventListener('cardsMasteredUpdated', handleGeneralTelemetry);
      window.removeEventListener('studyActivityUpdated', handleGeneralTelemetry);
      window.removeEventListener('moduleCompletedUpdated', handleGeneralTelemetry);
      window.removeEventListener('skillActivityUpdated', handleGeneralTelemetry);
      window.removeEventListener('skillProgressUpdated', handleGeneralTelemetry);
      window.removeEventListener('srsDeckUpdated', handleGeneralTelemetry);
      window.removeEventListener('learningProfileUpdated', handleLearningProfileUpdated);
      window.removeEventListener('learningMethodUpdated', handleLearningMethodUpdated);
      window.removeEventListener('skillPyramidUpdated', handleSkillPyramidUpdated);
      window.removeEventListener('oralImmersionUpdated', handleOralImmersionUpdated);
    };
  }, [totalUniqueCardsCount]);

  // Listener global de comandos desde Android Auto (vehículo)
  useEffect(() => {
    const unsubscribe = subscribeToAndroidAutoCommands((action, payload) => {
      console.log(`[AndroidAuto -> App] Comando recibido: ${action} (${payload})`);
      setPendingAutoCommand({ action, payload, id: Date.now() });
      setViewMode("driving");
    });
    return () => unsubscribe();
  }, []);

  const [isImageLoading, setIsImageLoading] = useState(null);
  const [isTutorOpen, setIsTutorOpen] = useState(false);
  const [isTutorFullscreen, setIsTutorFullscreen] = useState(false);
  const [chatMessages, setChatMessages] = useState([{
    role: "model",
    parts: [{
      text: "¡Hallo! Soy tu tutor experto de alemán. He guardado nuestro historial. ¿En qué te puedo ayudar hoy? 🇩🇪"
    }]
  }]);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef(null);

  const verifyAccessWithServer = async (targetUser, { silent = false } = {}) => {
    if (!targetUser || targetUser.isAnonymous) {
      setAccessRole('user');
      setAccessStatus('unauthenticated');
      return;
    }

    const seq = ++authCheckSeqRef.current;
    const cached = getCachedAccessDecision(targetUser.uid);

    if (!functions) {
      if (cached.approved) {
        setAccessRole(cached.role);
        setAccessStatus('approved');
      } else {
        setAccessStatus('pending');
        if (!silent) {
          setAccessError('Servicio de verificación en la nube no disponible.');
        }
      }
      return;
    }

    try {
      const verifyFn = httpsCallable(functions, 'verifyOrRequestAccess');
      const consentVersion = getPendingLegalConsentVersion();
      const res = await verifyFn(consentVersion ? { consentVersion } : {});
      if (seq !== authCheckSeqRef.current) return;

      const data = res?.data || {};
      const nextStatus = ['approved', 'pending', 'revoked'].includes(data.status)
        ? data.status
        : 'pending';
      const nextRole = data.role === 'admin' ? 'admin' : 'user';

      if (data.needsTokenRefresh || nextStatus === 'approved') {
        await targetUser.getIdToken(true).catch(() => {});
      }

      setCachedAccessDecision(targetUser.uid, nextStatus, nextRole);
      setAccessRole(nextRole);
      setAccessError(null);
      setAccessStatus(nextStatus);
    } catch (err) {
      if (seq !== authCheckSeqRef.current) return;
      console.warn('[AuthAccessGate] Error verificando acceso:', err?.code || err?.message);

      if (isOfflineOrTransientNetworkError(err)) {
        if (cached.approved) {
          setAccessRole(cached.role);
          setAccessStatus('approved');
          setAccessError(null);
          return;
        }
        if (!silent) {
          setAccessError('Sin conexión a internet para validar tu acceso. Conéctate e inténtalo de nuevo.');
        }
        setAccessStatus('pending');
        return;
      }

      const codeStr = String(err?.code || '').toLowerCase();
      setCachedAccessDecision(targetUser.uid, 'revoked', 'user');
      setAccessRole('user');
      setActivePdfPresentation(null);
      clearPresentationPdfCache().catch(() => {});
      if (codeStr.includes('unauthenticated')) {
        setAccessStatus('unauthenticated');
      } else {
        setAccessError(err?.message || null);
        setAccessStatus('revoked');
      }
    }
  };

  // Observador principal de sesión (Sin login anónimo automático)
  useEffect(() => {
    if (!auth) {
      return;
    }
    processAuthRedirectResult(auth).catch((redirectErr) => {
      if (redirectErr?.message) {
        setAccessError(redirectErr.message);
      }
    });
    const clearSessionScopedState = async (nextUid = null) => {
      prevUidRef.current = nextUid;
      onboardingDismissedThisSessionRef.current = false;
      setIsOnboardingOpen(false);
      setIsPyramidDiagnosticOpen(false);
      setActivePdfPresentation(null);
      setVocabTierFilter(null);
      setUnlockedCards({});
      setCardImages({});
      setCompletedModuleIds([]);
      setStudiedCardIds([]);
      setStudiedCardsCount(0);
      await Promise.all([resetLocalUserCaches(), resetSrsLocalCache()]);
      setLearningProfile(getLearningProfileSync());
      setLearningMethod(getLearningMethodSync());
      setSkillPyramidState(getSkillPyramidStateSync());
      setOralImmersionState(getOralImmersionStateSync());
      setRoleplayInitialScenarioId(null);
      setSrsGrammarErrorSummary(getSrsGrammarErrorSummarySync());
      setChatMessages([{
        role: "model",
        parts: [{
          text: "¡Hallo! Soy tu tutor experto de alemán. He guardado nuestro historial. ¿En qué te puedo ayudar hoy? 🇩🇪"
        }]
      }]);
    };

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser || currentUser.isAnonymous) {
        const wasAnon = Boolean(currentUser?.isAnonymous);
        authCheckSeqRef.current += 1;
        if (prevUidRef.current !== null) {
          await clearSessionScopedState(null);
        }
        setUser(null);
        setAccessRole('user');
        setAccessError(null);
        setAccessStatus('unauthenticated');
        if (wasAnon) {
          await signOutUnified({ authInstance: auth }).catch(() => {});
        }
        return;
      }

      if (prevUidRef.current && prevUidRef.current !== currentUser.uid) {
        await clearSessionScopedState(currentUser.uid);
      } else {
        prevUidRef.current = currentUser.uid;
      }

      setUser(currentUser);
      setAccessError(null);
      const cached = getCachedAccessDecision(currentUser.uid);

      if (cached.approved) {
        setAccessRole(cached.role);
        setAccessStatus('approved');
        verifyAccessWithServer(currentUser, { silent: true });
      } else {
        setAccessStatus('checking');
        await verifyAccessWithServer(currentUser, { silent: false });
      }
    });
    return () => unsubscribe();
  }, []);

  // Listener en tiempo real sobre access_control/{uid} para aprobación o revocación instantánea
  useEffect(() => {
    if (!user || user.isAnonymous || !db || user.uid === 'offline_user') return;
    const accessRef = doc(db, 'access_control', user.uid);
    const unsubscribe = onSnapshot(
      accessRef,
      async (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data() || {};
        const nextStatus = ['approved', 'pending', 'revoked'].includes(data.status)
          ? data.status
          : 'pending';
        const nextRole = data.role === 'admin' ? 'admin' : 'user';

        if (nextStatus === 'approved') {
          try {
            const tokenRes = await user.getIdTokenResult();
            const hasApprovedClaim = tokenRes?.claims?.approved === true;
            const hasMatchingAdminClaim = Boolean(tokenRes?.claims?.admin) === (nextRole === 'admin');
            if ((!hasApprovedClaim || !hasMatchingAdminClaim) && functions) {
              const consentVersion = getPendingLegalConsentVersion();
              await httpsCallable(functions, 'verifyOrRequestAccess')(consentVersion ? { consentVersion } : {}).catch(() => {});
              await user.getIdToken(true).catch(() => {});
            } else if (!hasApprovedClaim || !hasMatchingAdminClaim) {
              await user.getIdToken(true).catch(() => {});
            }
          } catch {
            // Reintentará en la próxima sincronización de claims
          }
          setCachedAccessDecision(user.uid, 'approved', nextRole);
          setAccessRole(nextRole);
          setAccessError(null);
          setAccessStatus('approved');
        } else {
          setCachedAccessDecision(user.uid, nextStatus, 'user');
          setActivePdfPresentation(null);
          clearPresentationPdfCache().catch(() => {});
          await user.getIdToken(true).catch(() => {});
          setAccessRole('user');
          setAccessStatus(nextStatus);
        }
      },
      (err) => {
        console.warn('[AccessControl Listener]:', err?.message || err);
      }
    );
    return () => unsubscribe();
  }, [user]);

  // Soporte de enlace directo /?action=delete-account desde /delete-account.html
  useEffect(() => {
    if (!user || user.isAnonymous || accessStatus !== 'approved') return undefined;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'delete-account') {
        params.delete('action');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        const timer = setTimeout(() => {
          setProfileInitialSection('delete-account');
          setViewMode('profile');
          setIsHomeOpen(false);
        }, 0);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignorar URL inválida
    }
    return undefined;
  }, [user, accessStatus]);

  // Revalidación silenciosa al recuperar conectividad tras modo avión / túneles
  useEffect(() => {
    if (!user || user.isAnonymous) return;
    const handleOnline = () => {
      verifyAccessWithServer(user, { silent: accessStatus === 'approved' });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [user, accessStatus]);

  // Sincronización pedagógica y SRS solo cuando el usuario está aprobado
  useEffect(() => {
    if (!user || user.isAnonymous || accessStatus !== 'approved' || user.uid === 'offline_user') return undefined;
    let cancelled = false;
    (async () => {
      await Promise.all([
        syncPedagogyProgressFromCloud(user.uid),
        syncSrsDeckFromCloud(user.uid),
      ]);
      if (cancelled) return;
      const [profile, studiedIds, completedIds, syncedMethod, syncedPyramid, syncedOral, grammarSummary] =
        await Promise.all([
          getLearningProfile(),
          getStudiedCardIds(),
          getCompletedModuleIds(),
          getLearningMethod(),
          getSkillPyramidState(),
          getOralImmersionState(),
          getSrsGrammarErrorSummary(),
        ]);
      if (cancelled) return;
      if (Array.isArray(studiedIds)) setStudiedCardIds(studiedIds);
      if (Array.isArray(completedIds)) setCompletedModuleIds(completedIds);
      setLearningProfile(profile || getLearningProfileSync());
      setLearningMethod(syncedMethod || getLearningMethodSync());
      setSkillPyramidState(syncedPyramid || getSkillPyramidStateSync());
      setOralImmersionState(syncedOral || getOralImmersionStateSync());
      setSrsGrammarErrorSummary(grammarSummary || getSrsGrammarErrorSummarySync());
      if (!profile?.onboardingCompleted && !profile?.skipped && !onboardingDismissedThisSessionRef.current) {
        setIsOnboardingOpen(true);
      }
      setHasLoadedLearningProfile(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, accessStatus]);

  useEffect(() => {
    if (!user || user.isAnonymous || accessStatus !== 'approved' || !db || user.uid === 'offline_user') return;
    const userUnlockedRef = collection(db, 'artifacts', appId, 'users', user.uid, 'unlockedCards');
    const unsubscribe = onSnapshot(userUnlockedRef, snapshot => {
      const unlocked = {};
      snapshot.forEach(doc => {
        unlocked[doc.id] = doc.data();
      });
      setUnlockedCards(unlocked);
    }, error => console.error("Error cargando desbloqueos:", error));
    return () => unsubscribe();
  }, [user, accessStatus]);

  useEffect(() => {
    if (!user || user.isAnonymous || accessStatus !== 'approved' || !db || user.uid === 'offline_user') return;
    const chatDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'chat', 'history');
    const unsubscribe = onSnapshot(chatDocRef, docSnap => {
      if (isChatLoadingRef.current) return;
      if (docSnap.exists()) {
        setChatMessages(docSnap.data().messages || []);
      } else {
        const initialMsgs = [{
          role: "model",
          parts: [{
            text: "¡Hallo! Soy tu tutor experto de alemán. He guardado nuestro historial. ¿En qué te puedo ayudar hoy? 🇩🇪"
          }]
        }];
        setChatMessages(initialMsgs);
        setDoc(chatDocRef, {
          messages: initialMsgs
        }).catch(console.error);
      }
    }, error => console.error("Error cargando chat:", error));
    return () => unsubscribe();
  }, [user, accessStatus]);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [chatMessages, isTutorOpen, isChatLoading, isTutorFullscreen]);

  const markWelcomeTourSeen = useCallback(() => {
    welcomeTourCheckedRef.current = true;
    try {
      localStorage.setItem(WELCOME_TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignorar cuota o modo privado
    }
  }, []);

  const handleDismissWelcomeTour = useCallback(() => {
    markWelcomeTourSeen();
    setIsWelcomeTourOpen(false);
  }, [markWelcomeTourSeen]);

  const handleReplayWelcomeTour = useCallback(() => {
    setHelpCenterState((prev) => ({ ...prev, isOpen: false }));
    setIsWelcomeTourOpen(true);
  }, [setHelpCenterState]);

  useEffect(() => {
    if (accessStatus !== 'approved' || !hasLoadedLearningProfile || !isHomeOpen) return undefined;
    if (isOnboardingOpen || isPyramidDiagnosticOpen || activePdfPresentation || helpCenterState.isOpen) return undefined;
    if (welcomeTourCheckedRef.current) return undefined;
    try {
      if (localStorage.getItem(WELCOME_TOUR_STORAGE_KEY) === '1') {
        welcomeTourCheckedRef.current = true;
        return undefined;
      }
    } catch {
      return undefined;
    }
    welcomeTourCheckedRef.current = true;
    const timer = setTimeout(() => {
      setIsWelcomeTourOpen(true);
    }, 80);
    return () => clearTimeout(timer);
  }, [
    accessStatus,
    hasLoadedLearningProfile,
    isHomeOpen,
    isOnboardingOpen,
    isPyramidDiagnosticOpen,
    activePdfPresentation,
    helpCenterState.isOpen,
  ]);

  // --- GESTIÓN NATIVA DEL HARDWARE BACK BUTTON (ANDROID LIFO LAYER) ---
  useEffect(() => {
    const backButtonListener = CapacitorApp.addListener('backButton', () => {
      if (activePdfPresentation) {
        setActivePdfPresentation(null);
        return;
      }
      if (fullscreenImage) {
        setFullscreenImage(null);
        return;
      }
      if (helpCenterState.isOpen) {
        setHelpCenterState((prev) => ({ ...prev, isOpen: false }));
        return;
      }
      if (isWelcomeTourOpen) {
        handleDismissWelcomeTour();
        return;
      }
      if (isMenuOpen) {
        setIsMenuOpen(false);
        return;
      }
      if (activeSubcategorySheet) {
        setActiveSubcategorySheet(null);
        return;
      }
      if (isPyramidDiagnosticOpen) {
        setIsPyramidDiagnosticOpen(false);
        return;
      }
      if (isOnboardingOpen) {
        handleDismissOnboarding();
        return;
      }
      if (isTutorOpen) {
        setIsTutorOpen(false);
        return;
      }
      if (storyState?.isOpen) {
        closeStoryModal();
        return;
      }
      if (activeSubmodalBackHandlerRef.current && activeSubmodalBackHandlerRef.current()) {
        return;
      }
      if (activePresentationId || activeStudyPlanId) {
        handleExitToOrigin();
        return;
      }
      if (viewMode !== "flashcards") {
        handleExitToOrigin();
        return;
      }
      if (!isHomeOpen) {
        setIsHomeOpen(true);
        return;
      }
      CapacitorApp.exitApp();
    });

    return () => {
      backButtonListener.then(listener => listener.remove());
    };
  }, [
    activePdfPresentation, fullscreenImage, helpCenterState.isOpen, isWelcomeTourOpen, isMenuOpen,
    activeSubcategorySheet, isPyramidDiagnosticOpen, isOnboardingOpen, isTutorOpen, storyState,
    activePresentationId, activeStudyPlanId, viewMode, isHomeOpen,
    handleDismissWelcomeTour, handleDismissOnboarding, closeStoryModal, handleExitToOrigin
  ]);
  const activeChapter = useMemo(() => chapters.find(c => c.id === Number(activeChapterId)) || chapters[0], [activeChapterId]);
  const activePresentation = useMemo(() => goetheModules.find(p => p.id === activePresentationId), [activePresentationId]);
  
  const categories = useMemo(() => {
    if (!activeChapter?.words) return ['Todas'];
    if (activeChapter.categoryFilter && Array.isArray(activeChapter.categoryFilter)) {
      return activeChapter.categoryFilter;
    }
    return ['Todas', ...new Set(activeChapter.words.map(w => w.category).filter(Boolean))];
  }, [activeChapter]);


  const displayedWords = useMemo(() => {
    if (searchTerm.trim() !== "") {
      const normalizeStr = str => str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";
      const normTerm = normalizeStr(searchTerm);
      return chapters.flatMap(c => c.words.map(w => ({
        ...w,
        chapter: c.title,
        emoji: c.emoji,
        isRedemittel: c.isRedemittel
      }))).filter(w => normalizeStr(w.de).includes(normTerm) || normalizeStr(w.es).includes(normTerm) || normalizeStr(w.pron).includes(normTerm) || normalizeStr(w.type).includes(normTerm) || (w.category && normalizeStr(w.category).includes(normTerm)));
    }
    if (vocabTierFilter && Number(vocabTierFilter.tier)) {
      const seen = new Set();
      const filtered = [];
      for (const c of chapters) {
        for (const w of c.words || []) {
          const id = w?.de ? getSafeId(w.de).substring(0, 150) : '';
          if (!id || seen.has(id)) continue;
          const cls = classifyWordVocabularyTier(w, c.id, vocabTierFilter.specialtyId);
          const matchesTier =
            vocabTierFilter.tier === 1
              ? cls.tier === 1
              : vocabTierFilter.tier === 2
                ? cls.tier === 2
                : cls.tier === 3 && cls.isSpecialtyMatch;
          if (matchesTier) {
            seen.add(id);
            filtered.push({
              ...w,
              chapter: c.title,
              emoji: c.emoji,
              isRedemittel: c.isRedemittel,
            });
          }
        }
      }
      return filtered;
    }
    if (!activeChapter) return [];
    let words = activeChapter.words.map(w => ({
      ...w,
      chapter: activeChapter.title,
      emoji: activeChapter.emoji
    }));
    if (selectedCategory && selectedCategory !== "Todas") {
      words = words.filter(w => w.category === selectedCategory);
    }
    return words;
  }, [searchTerm, vocabTierFilter, activeChapter, selectedCategory]);
  const revealAll = () => {
    const all = {};
    displayedWords.forEach((_, i) => {
      all[i] = true;
    });
    setRevealedCards(all);
  };
  const hideAll = () => setRevealedCards({});
  const saveChapterStoriesToLocalCache = async (chapId, storiesList = []) => {
    const chapKey = String(chapId ?? "").trim();
    if (!chapKey) return;
    try {
      const existingCache = (await localforage.getItem(CHAPTER_STORIES_CACHE_KEY)) || {};
      const byChapter = { ...(existingCache.byChapter || {}) };
      const byId = { ...(existingCache.byId || {}) };
      const cleanList = (Array.isArray(storiesList) ? storiesList : [])
        .filter((s) => s && (s.cuento_aleman || s.de))
        .map((s, idx) => ({
          ...s,
          id: s.id || `chapter_${chapKey}_story_${s.storyIndex || idx + 1}`,
          chapterId: chapId,
          chapterKey: chapKey,
          storyIndex: Number(s.storyIndex) || idx + 1
        }))
        .sort((a, b) => a.storyIndex - b.storyIndex)
        .slice(0, 3);

      byChapter[chapKey] = cleanList;
      for (const item of cleanList) {
        byId[item.id] = item;
      }

      await localforage.setItem(CHAPTER_STORIES_CACHE_KEY, {
        ...byChapter,
        byChapter,
        byId,
        totalStories: Object.keys(byId).length,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      console.warn("[ChapterStories Cache] Error guardando en localforage:", err);
    }
  };

  const loadChapterStoriesFromCacheAndCloud = async (chapId) => {
    const chapKey = String(chapId ?? "").trim();
    if (!chapKey) return [];

    const bySlot = new Map();
    try {
      const localCache = await localforage.getItem(CHAPTER_STORIES_CACHE_KEY);
      const localList = localCache?.byChapter?.[chapKey] || localCache?.[chapKey] || [];
      if (Array.isArray(localList)) {
        for (const item of localList) {
          if (item && (item.cuento_aleman || item.de)) {
            const slot = Number(item.storyIndex) || bySlot.size + 1;
            if (slot >= 1 && slot <= 3) bySlot.set(slot, { ...item, storyIndex: slot });
          }
        }
      }
    } catch {
      // Ignorar caché corrupta de cuentos locales
    }

    if (db) {
      try {
        const snaps = await Promise.all(
          [1, 2, 3].map((slotIdx) =>
            getDoc(doc(db, "global_chapter_stories", `chapter_${chapKey}_story_${slotIdx}`))
          )
        );
        for (const snap of snaps) {
          if (snap.exists()) {
            const d = snap.data();
            if (d && (d.cuento_aleman || d.de)) {
              const slot = Number(d.storyIndex) || 1;
              bySlot.set(slot, { id: snap.id, ...d, storyIndex: slot });
            }
          }
        }
      } catch (cloudErr) {
        console.warn("[ChapterStories Cloud] Usando caché local offline:", cloudErr?.message || cloudErr);
      }
    }

    const merged = Array.from(bySlot.values())
      .sort((a, b) => (a.storyIndex || 0) - (b.storyIndex || 0))
      .slice(0, 3);

    if (merged.length > 0) {
      await saveChapterStoriesToLocalCache(chapId, merged);
    }
    return merged;
  };

  const handleSelectChapterStorySlot = (slotNumber) => {
    const target = (storyState.stories || []).find((s) => Number(s.storyIndex) === Number(slotNumber));
    if (!target) return;
    stopCurrentAudio();
    setStoryState((prev) => ({
      ...prev,
      activeSlot: Number(slotNumber),
      titulo: target.titulo || `Cuento ${slotNumber}`,
      de: target.cuento_aleman || target.de || "",
      es: target.traduccion_espanol || target.es || ""
    }));
  };

  const handleCreateNewChapterStory = async (existingStoriesOverride = null, chapterOverride = null) => {
    const targetChapter = chapterOverride || activeChapter;
    if (!targetChapter) return;
    storyAbortRef.current?.abort();
    stopCurrentAudio();

    const currentStories = Array.isArray(existingStoriesOverride)
      ? existingStoriesOverride
      : Array.isArray(storyState.stories)
        ? storyState.stories
        : [];

    // Límite estricto FinOps: si ya existen los 3 cuentos del capítulo, nunca volver a llamar al LLM
    if (currentStories.length >= 3) {
      const lastStory = currentStories[currentStories.length - 1];
      setStoryState((prev) => ({
        ...prev,
        isOpen: true,
        loading: false,
        stories: currentStories,
        activeSlot: Number(lastStory.storyIndex) || 3,
        titulo: lastStory.titulo || "Cuento 3",
        de: lastStory.cuento_aleman || lastStory.de || "",
        es: lastStory.traduccion_espanol || lastStory.es || "",
        chapterId: targetChapter.id
      }));
      return;
    }

    const wordsSource =
      Number(targetChapter.id) === Number(activeChapter?.id)
        ? (targetChapter.words || displayedWords)
        : (targetChapter.words || []);
    const palabrasValidas = wordsSource
      .filter((w) => w?.de && w.de.length > 2)
      .slice(0, 8)
      .map((w) => w.de);

    if (palabrasValidas.length === 0) {
      setStoryState((prev) => ({
        ...prev,
        isOpen: true,
        loading: false,
        de: "No hay suficientes palabras en este capítulo para generar un cuento.",
        es: "Por favor, agrega palabras de vocabulario antes de generar."
      }));
      return;
    }

    const nextSlot = Math.min(3, currentStories.length + 1);
    setStoryState((prev) => ({
      ...prev,
      isOpen: true,
      loading: true,
      activeSlot: nextSlot,
      stories: currentStories,
      chapterId: targetChapter.id,
      titulo: `Generando Cuento ${nextSlot}/3...`,
      de: "",
      es: ""
    }));

    const attemptFetch = async () => {
      storyAbortRef.current?.abort();
      const controller = new AbortController();
      storyAbortRef.current = controller;
      const idToken = user ? await user.getIdToken().catch(() => "") : "";
      const response = await fetch(API_ENDPOINTS.STORY_GEN, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({
          palabrasVocabulario: palabrasValidas,
          chapterId: targetChapter.id,
          chapterTitle: targetChapter.title
        })
      });
      if (!response.ok) throw new Error("Failed to generate story");
      let resolvedPayload = null;
      let rawBuffer = "";
      await readSseJsonStream(response, {
        signal: controller.signal,
        onEvent: (data) => {
          resolvedPayload = data;
          const deText = data?.cuento_aleman || data?.de || "";
          const esText = data?.traduccion_espanol || data?.es || "";
          if (deText || esText) {
            setStoryState((prev) => ({
              ...prev,
              loading: false,
              de: deText || prev.de,
              es: esText || prev.es
            }));
          }
        },
        onParseError: (raw) => {
          rawBuffer += raw || "";
          const extractPartial = (buffer, fieldName) => {
            const regex = new RegExp(`"${fieldName}"\\s*:\\s*"([^"]*)`);
            const match = buffer.match(regex);
            return match ? match[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\t/g, "\t") : "";
          };
          const partialDe = extractPartial(rawBuffer, "cuento_aleman") || extractPartial(rawBuffer, "de");
          const partialEs = extractPartial(rawBuffer, "traduccion_espanol") || extractPartial(rawBuffer, "es");
          if (partialDe || partialEs) {
            setStoryState((prev) => ({
              ...prev,
              loading: false,
              de: partialDe || "Escribiendo cuento...",
              es: partialEs || "Traduciendo..."
            }));
          }
        }
      });
      if (resolvedPayload && typeof resolvedPayload === "object") {
        return resolvedPayload;
      }
      const jsonMatch = rawBuffer.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("Formato JSON no encontrado.");
      }
      return JSON.parse(jsonMatch[0]);
    };

    const applyStoryResult = async (data) => {
      const returnedStory = data.story || {
        id: `chapter_${targetChapter.id}_story_${data.storyIndex || nextSlot}`,
        chapterId: targetChapter.id,
        storyIndex: Number(data.storyIndex) || nextSlot,
        titulo: data.titulo || `Cuento ${nextSlot}`,
        cuento_aleman: data.cuento_aleman || data.de || "",
        traduccion_espanol: data.traduccion_espanol || data.es || "",
        palabras_clave_usadas: data.palabras_clave_usadas || []
      };

      const mergedStories = Array.isArray(data.stories) && data.stories.length > 0
        ? data.stories
        : [...currentStories.filter((s) => Number(s.storyIndex) !== Number(returnedStory.storyIndex)), returnedStory]
            .sort((a, b) => (Number(a.storyIndex) || 0) - (Number(b.storyIndex) || 0))
            .slice(0, 3);

      await saveChapterStoriesToLocalCache(targetChapter.id, mergedStories);

      setStoryState({
        isOpen: true,
        loading: false,
        chapterId: targetChapter.id,
        stories: mergedStories,
        activeSlot: Number(returnedStory.storyIndex) || mergedStories.length,
        titulo: returnedStory.titulo || `Cuento ${returnedStory.storyIndex || nextSlot}`,
        de: returnedStory.cuento_aleman || returnedStory.de || "",
        es: returnedStory.traduccion_espanol || returnedStory.es || ""
      });
    };

    try {
      const data = await attemptFetch();
      await applyStoryResult(data);
    } catch (e) {
      if (e?.name === "AbortError") return;
      console.warn("Intento 1 falló, reintentando...", e);
      try {
        await new Promise((resolve) => setTimeout(resolve, 600));
        const data = await attemptFetch();
        await applyStoryResult(data);
      } catch (retryError) {
        if (retryError?.name === "AbortError") return;
        console.error("Intento 2 falló:", retryError);
        setStoryState((prev) => ({
          ...prev,
          isOpen: true,
          loading: false,
          de: "Error al generar el cuento.",
          es: "Por favor, intenta de nuevo más tarde."
        }));
      }
    }
  };

  const generateStory = async (chapterOverride = null) => {
    const targetChapter = chapterOverride && chapterOverride.id ? chapterOverride : activeChapter;
    if (!targetChapter) return;
    storyAbortRef.current?.abort();
    stopCurrentAudio();

    setStoryState((prev) => ({
      ...prev,
      isOpen: true,
      loading: true,
      chapterId: targetChapter.id,
      de: "",
      es: ""
    }));

    const savedStories = await loadChapterStoriesFromCacheAndCloud(targetChapter.id);
    if (savedStories.length > 0) {
      const firstStory = savedStories[0];
      setStoryState({
        isOpen: true,
        loading: false,
        chapterId: targetChapter.id,
        stories: savedStories,
        activeSlot: Number(firstStory.storyIndex) || 1,
        titulo: firstStory.titulo || "Cuento 1",
        de: firstStory.cuento_aleman || firstStory.de || "",
        es: firstStory.traduccion_espanol || firstStory.es || ""
      });
      return;
    }

    await handleCreateNewChapterStory([], targetChapter);
  };

  const handleOpenChapterStory = (chapterId = 1) => {
    const target = chapters.find((c) => Number(c.id) === Number(chapterId)) || chapters[0];
    if (!target) return;
    handleOpenChapter(target.id, 'flashcards');
    generateStory(target);
  };

  const groupWordsByCategory = words => {
    return words.reduce((acc, word) => {
      const cat = word.category || "General";
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(word);
      return acc;
    }, {});
  };
  const sendChatMessage = async () => {
    if (!chatInput.trim() || isChatLoadingRef.current) return;
    isChatLoadingRef.current = true;
    if (isValidGermanWritingInput(chatInput, 4)) {
      recordSkillEvidence('writing', { accuracyPct: 75, weight: 1, countDaily: true }).catch(() => {});
    }
    const newUserMessage = {
      role: "user",
      parts: [{
        text: chatInput
      }]
    };
    const newMessages = [...chatMessages, newUserMessage];
    setChatMessages(newMessages);
    setChatInput("");
    setIsChatLoading(true);
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    const updateLastAssistantMessage = (nextMsg) => {
      setChatMessages(prev => {
        const updated = [...prev];
        updated[updated.length - 1] = nextMsg;
        return updated;
      });
    };

    try {
      const activeUser = auth?.currentUser || user;
      const idToken = activeUser ? await activeUser.getIdToken().catch(() => '') : '';
      const sanitizedHistory = newMessages.map((m) => ({
        role: m?.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m?.parts?.[0]?.text || '') }]
      }));

      const response = await fetch(API_ENDPOINTS.TUTOR_CHAT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({
          historialConversacion: sanitizedHistory,
          responseFormat: 'structured_v2',
          action: 'turn',
          uid: activeUser?.uid
        })
      });

      if (!response.ok) {
        const errDetail = await response.text().catch(() => '');
        const httpErr = new Error(`HTTP ${response.status}: ${errDetail || response.statusText || 'Failed to connect to tutor'}`);
        httpErr.status = response.status;
        httpErr.detail = errDetail;
        throw httpErr;
      }

      let currentText = "";
      let resolvedFinalMsg = null;

      const applyTutorEvent = (data) => {
        if (!data || typeof data !== 'object') return;
        if (typeof data.error === 'string' && data.error.trim()) {
          throw new Error(data.error);
        }
        if (data?.type === 'reply_de_ready' && data.replyDe) {
          currentText = `> 🇩🇪 **${data.replyDe}**`;
          updateLastAssistantMessage({
            role: "model",
            parts: [{ text: currentText }],
            structuredMeta: { replyDe: data.replyDe }
          });
        } else if (data?.type === 'structured_v2' && data.payload) {
          const p = data.payload;
          const formattedText = [p.replyMarkdownEs, p.replyDe ? `\n\n> 🇩🇪 **${p.replyDe}**` : '']
            .filter(Boolean)
            .join('')
            .trim();
          currentText = formattedText || p.replyDe || '';
          resolvedFinalMsg = {
            role: "model",
            parts: [{ text: currentText }],
            structuredMeta: {
              replyDe: p.replyDe || '',
              translationEs: p.translationEs || '',
              grammarCorrections: Array.isArray(p.grammarCorrections) ? p.grammarCorrections : [],
              suggestedReplies: Array.isArray(p.suggestedReplies) ? p.suggestedReplies : [],
              newVocabulary: Array.isArray(p.newVocabulary) ? p.newVocabulary : []
            }
          };
          updateLastAssistantMessage(resolvedFinalMsg);
        } else if (data?.replyMarkdownEs || data?.replyDe) {
          const formattedText = [data.replyMarkdownEs, data.replyDe ? `\n\n> 🇩🇪 **${data.replyDe}**` : '']
            .filter(Boolean)
            .join('')
            .trim();
          currentText = formattedText || data.replyDe || '';
          resolvedFinalMsg = {
            role: "model",
            parts: [{ text: currentText }],
            structuredMeta: {
              replyDe: data.replyDe || '',
              translationEs: data.translationEs || '',
              grammarCorrections: Array.isArray(data.grammarCorrections) ? data.grammarCorrections : [],
              suggestedReplies: Array.isArray(data.suggestedReplies) ? data.suggestedReplies : [],
              newVocabulary: Array.isArray(data.newVocabulary) ? data.newVocabulary : []
            }
          };
          updateLastAssistantMessage(resolvedFinalMsg);
        } else if (data?.text) {
          currentText += data.text;
          updateLastAssistantMessage({
            role: "model",
            parts: [{ text: currentText }]
          });
        }
      };

      setChatMessages([...newMessages, {
        role: "model",
        parts: [{
          text: ""
        }],
        structuredMeta: null
      }]);
      setIsChatLoading(false);

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json')) {
        const jsonData = await response.json();
        applyTutorEvent(jsonData);
      } else if (response.body && typeof response.body.getReader === 'function') {
        await readSseJsonStream(response, {
          signal: controller.signal,
          onEvent: applyTutorEvent,
          onParseError: () => {
            // Ignorar fragmentos JSON parciales durante streaming SSE
          }
        });
      } else {
        const rawBody = await response.text();
        if (rawBody.includes('data: ')) {
          for (const line of rawBody.split('\n')) {
            const trimmed = line.replace(/\r$/, '');
            if (!trimmed.startsWith('data: ')) continue;
            const payload = trimmed.slice(6).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              applyTutorEvent(JSON.parse(payload));
            } catch {
              // Ignorar línea SSE parcial
            }
          }
        } else if (rawBody.trim()) {
          try {
            applyTutorEvent(JSON.parse(rawBody));
          } catch {
            applyTutorEvent({ text: rawBody.trim() });
          }
        }
      }

      if (!currentText.trim()) {
        throw new Error('Respuesta vacía recibida del servidor del Tutor.');
      }

      const finalMessages = [
        ...newMessages,
        resolvedFinalMsg || {
          role: "model",
          parts: [{ text: currentText }]
        }
      ];
      setChatMessages(finalMessages);
      if (activeUser && db) {
        const chatDocRef = doc(db, 'artifacts', appId, 'users', activeUser.uid, 'chat', 'history');
        await setDoc(chatDocRef, {
          messages: finalMessages.slice(-40)
        }, {
          merge: true
        }).catch(e => console.warn("Chat guardado localmente debido a permisos:", e));
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      console.error("[TutorChat] Error de conexión:", {
        status: error?.status || null,
        message: error?.message || String(error),
        detail: error?.detail || null
      });
      setChatMessages([...newMessages, {
        role: "model",
        parts: [{
          text: "Lo siento, ha ocurrido un error de conexión con el servidor. Inténtalo de nuevo."
        }]
      }]);
    } finally {
      isChatLoadingRef.current = false;
      setIsChatLoading(false);
    }
  };
  const handleClearChatHistory = async () => {
    const welcomeMsg = [{
      role: "model",
      parts: [{
        text: "¡Hallo! Soy tu tutor de alemán (IA). Empecemos una nueva conversación. ¿Qué quieres practicar hoy? 🇩🇪"
      }]
    }];
    setChatMessages(welcomeMsg);
    if (user && !user.isAnonymous && db) {
      const chatDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'chat', 'history');
      await setDoc(chatDocRef, { messages: [] }, { merge: true }).catch(() => {});
    }
  };
  const openAiTutor = async (word, e) => {
    if (e) e.stopPropagation();
    setIsTutorOpen(true);
    const wordDe = typeof word === 'string' ? word : word.de;
    const wordEs = typeof word === 'string' ? "" : word.es;
    const prompt = `Hola tutor, estoy repasando la palabra "${wordDe}"${wordEs ? ` (${wordEs})` : ''}. ¿Me das un solo ejemplo súper corto de nivel A1 y me haces una pregunta rápida para poner a prueba si sé cómo usarla?`;
    setChatInput(prompt);
  };
  const generateCardImage = async (wordObj, e) => {
    if (e) e.stopPropagation();
    if (!wordObj || !wordObj.de) return;
    const safeId = getSafeId(wordObj.de).substring(0, 150);
    const slugId = wordObj.de.replace(/[\s/?!\\,.]+/g, '_').toLowerCase();
    const userDocRef = user && db ? doc(db, 'artifacts', appId, 'users', user.uid, 'unlockedCards', safeId) : null;

    setIsImageLoading(safeId);
    try {
      // 1. Verificar si ya se encuentra en el estado de React
      let imageUrl = cardImages[safeId];

      // 2. Si no está en estado, intentar obtener de caché localforage
      if (!imageUrl) {
        try {
          const cached = await localforage.getItem(`img_${safeId}`);
          if (cached) imageUrl = cached;
        } catch (lfErr) {
          console.warn("Error leyendo localforage:", lfErr);
        }
      }

      // 3. Si no está en caché local, consultar base de datos global de Firestore (global_flashcards)
      if (!imageUrl && db) {
        try {
          // Primero probar con slugId (formato de ID con el que se generaron el lote de 1000+ imágenes)
          let globalCacheRef = doc(db, 'global_flashcards', slugId);
          let globalCacheSnap = await getDoc(globalCacheRef);
          
          // Si no existe con slugId, intentar con el safeId (Base64)
          if (!globalCacheSnap.exists()) {
            globalCacheRef = doc(db, 'global_flashcards', safeId);
            globalCacheSnap = await getDoc(globalCacheRef);
          }

          if (globalCacheSnap.exists()) {
            const cachedData = globalCacheSnap.data();
            imageUrl = cachedData.videoUrl || cachedData.imageUrl || cachedData.imageBase64;
            if (imageUrl) {
              if (!imageUrl.endsWith('.mp4') && !imageUrl.includes('.mp4')) {
                imageUrl = await compressImage(imageUrl, 1024, 0.9);
              }
              await localforage.setItem(`img_${safeId}`, imageUrl).catch(e => console.warn(e));
            }
          } else {
            console.warn(`No se encontró imagen en global_flashcards ni con slugId: [${slugId}] ni safeId: [${safeId}]`);
          }
        } catch (cacheErr) {
          console.warn("Error al consultar global_flashcards en Firestore:", cacheErr);
        }
      }

      // 4. Actualizar estado de imágenes cargadas si se obtuvo una imagen
      if (imageUrl) {
        setCardImages(prev => ({
          ...prev,
          [safeId]: imageUrl
        }));
      }

      // 5. Desbloquear la tarjeta para el usuario
      setUnlockedCards(prev => ({
        ...prev,
        [safeId]: {
          unlocked: true,
          imageUrl: imageUrl || null
        }
      }));

      if (userDocRef) {
        await setDoc(userDocRef, {
          unlocked: true,
          imageUrl: imageUrl || null
        }, { merge: true }).catch(e => console.warn(e));
      }
    } catch (error) {
      console.error('Error al revelar imagen:', error);
    } finally {
      setIsImageLoading(null);
    }
  };
  const speakText = async (word, e) => {
    if (e) e.stopPropagation();
    const rawText = typeof word === 'string' ? word : word.de;
    const textToSpeak = splitGermanTitle(rawText).main || rawText;
    playGermanAudio(textToSpeak, { type: "vocab", voice: "Charon" });
  };

  const handleDesktopAction = (actionId) => {
    setActiveSubcategorySheet(null);
    switch (actionId) {
      case HOME_DESKTOP_ACTION_IDS.OPEN_MY_ROUTE_STUDY_PLAN:
        handleOpenMyRoute({ explorerTab: 'studyPlan' });
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_MY_ROUTE_CHAPTERS:
        handleOpenMyRoute({ explorerTab: 'chapters' });
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_REDEMITTEL:
        handleOpenChapter(22, 'flashcards');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_SRS_REVIEW:
        handleStartSrsReview();
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_QUICK_QUIZ:
        handleOpenSpecialView('quiz', { quizScope: 'chapter' });
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_CALL_MODE:
        handleOpenSpecialView('call');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_ROLEPLAY:
        handleOpenSpecialView('roleplay');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_ORAL_EXAMINER:
        setShadowingInitialTab('read_aloud');
        handleOpenSpecialView('shadowing');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_TUTOR_AI:
        handleOpenTutorFromHome();
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_PHOTO_MODE:
        handleOpenSpecialView('photo');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_LESELABOR:
        handleOpenSpecialView('reading');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_CHAPTER_STORY:
        handleOpenChapterStory(activeChapterId || 1);
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_SERIALIZED_BOOK:
        setSerializedBookLength('short');
        handleOpenSpecialView('serialized_book');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_FAHRMODUS:
        handleOpenSpecialView('driving');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_PODCASTS:
        handleOpenSpecialView('podcast');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_VERB_PREP_LAB:
        handleOpenSpecialView('verb_prep_lab');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_SYNTAX_LAB:
        handleOpenSpecialView('syntax_lab');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_TRANSCRIPTION:
        handleOpenSpecialView('transcription');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_PHRASE_DIALOGUE:
        handleOpenSpecialView('phrase');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_GRAMMAR_BRIDGE:
        handleOpenMyRoute({ method: 'skill_pyramid' });
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_GOETHE_HOREN:
        handleOpenGoetheModule('g_horen');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_GOETHE_LESEN:
        handleOpenGoetheModule('g_lesen');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_GOETHE_SCHREIBEN:
        handleOpenGoetheModule('g_schreiben');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_GOETHE_SPRECHEN:
        handleOpenGoetheModule('g_sprechen');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_EMAIL_SIMULATOR:
        handleOpenSpecialView('long_essay');
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_MY_ROUTE:
        handleOpenMyRoute();
        break;
      case HOME_DESKTOP_ACTION_IDS.OPEN_DIAGNOSTIC:
        if (learningMethod === 'skill_pyramid') {
          setIsPyramidDiagnosticOpen(true);
        } else {
          setIsOnboardingOpen(true);
        }
        break;
      default:
        break;
    }
  };

  const handleHelpAction = (actionId) => {
    setHelpCenterState((prev) => ({ ...prev, isOpen: false }));
    setIsMenuOpen(false);
    switch (actionId) {
      case 'open_study_plan_cap1':
        handleOpenStudyPlan('sp_1');
        break;
      case 'open_goethe_horen':
        handleOpenGoetheModule('g_horen');
        break;
      case 'open_flashcards':
        handleOpenChapter(activeChapterId || 1, 'flashcards');
        break;
      case 'open_table_redemittel':
        handleOpenChapter(22, 'table');
        break;
      case 'open_chapter_story':
        handleOpenChapterStory(activeChapterId || 1);
        break;
      case 'open_leselabor':
        handleOpenSpecialView('reading');
        break;
      case 'open_verb_prep_lab':
        handleOpenSpecialView('verb_prep_lab');
        break;
      case 'open_syntax_lab':
        handleOpenSpecialView('syntax_lab');
        break;
      case 'open_tutor_ai':
        handleOpenTutorFromHome();
        break;
      case 'open_roleplay':
        handleOpenSpecialView('roleplay');
        break;
      case 'open_call_mode':
        handleOpenSpecialView('call');
        break;
      case 'open_photo_mode':
        handleOpenSpecialView('photo');
        break;
      case 'open_podcasts':
        handleOpenSpecialView('podcast');
        break;
      case 'open_fahrmodus':
        handleOpenSpecialView('driving');
        break;
      case 'open_email_simulator':
        handleOpenSpecialView('long_essay');
        break;
      case 'open_quiz_srs':
        handleStartSrsReview();
        break;
      case 'open_profile_offline':
        handleOpenSpecialView('profile');
        break;
      case 'switch_official_cefr':
        handleOpenMyRoute({ method: 'official_cefr' });
        break;
      case 'switch_skill_pyramid':
        handleOpenMyRoute({ method: 'skill_pyramid' });
        break;
      case 'open_onboarding':
        setIsOnboardingOpen(true);
        break;
      default:
        break;
    }
  };

  if (!user || user.isAnonymous || accessStatus !== 'approved') {
    return (
      <AuthAccessGate
        user={user}
        auth={auth}
        accessStatus={accessStatus}
        verificationError={accessError}
        onRecheckAccess={() => verifyAccessWithServer(user, { silent: false })}
      />
    );
  }

  const isBottomNavVisible =
    !IMMERSIVE_VIEWS.includes(viewMode) &&
    !activePdfPresentation &&
    !fullscreenImage;
  const activeBottomTab =
    viewMode === 'profile'
      ? 'profile'
      : viewMode === 'my_route'
        ? 'my_route'
        : viewMode === 'search'
          ? 'search'
          : 'home';

  return <Suspense fallback={
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 gap-3">
      <Loader2 className="animate-spin text-yellow-400" size={36} />
      <span className="font-bold text-slate-300 text-sm">Cargando interfaz...</span>
    </div>
  }>
    <div className="min-h-[100svh] bg-slate-50 font-sans text-slate-800 flex flex-col overflow-y-auto relative">
      
      {viewMode === "presentation" && activePresentationId && activePresentation ? (
        <PresentationViewer
          presentation={activePresentation}
          onClose={handleExitToOrigin}
          cardImages={cardImages}
          generateCardImage={generateCardImage}
          isImageLoading={isImageLoading}
          openAiTutor={openAiTutor}
          setFullscreenImage={setFullscreenImage}
          unlockedCards={unlockedCards}
          speakText={speakText}
          lazyLoadImage={lazyLoadImage}
          onOpenPdfPresentation={setActivePdfPresentation}
          onOpenHelp={openHelpCenter}
          onNextModule={(nextId) => (nextId ? handleOpenGoetheModule(nextId) : setActivePresentationId(null))}
        />
      ) : viewMode === "studyPlan" && activeStudyPlanId ? (() => {
        const activeModule = studyPlanModules.find(m => m.id === activeStudyPlanId);
        if (!activeModule) return null;
        return (
          <PresentationViewer
            presentation={activeModule}
            onClose={handleExitToOrigin}
            cardImages={cardImages}
            generateCardImage={generateCardImage}
            isImageLoading={isImageLoading}
            openAiTutor={openAiTutor}
            setFullscreenImage={setFullscreenImage}
            unlockedCards={unlockedCards}
            speakText={speakText}
            lazyLoadImage={lazyLoadImage}
            onOpenPdfPresentation={setActivePdfPresentation}
            onOpenHelp={openHelpCenter}
            onNextModule={(nextId) => (nextId ? handleOpenStudyPlan(nextId) : setActiveStudyPlanId(null))}
          />
        );
      })() : viewMode === "driving" ? (
        <DrivingMode
          activeChapterId={activeChapterId}
          chapters={chapters}
          onExit={handleExitToOrigin}
          onOpenHelp={openHelpCenter}
          pendingAutoCommand={pendingAutoCommand}
          onClearAutoCommand={() => setPendingAutoCommand(null)}
          onWordStudied={(wordObj) => {
            if (wordObj?.de) {
              drivingCompletedCardsRef.current += 1;
              if (drivingCompletedCardsRef.current % 10 === 0) {
                recordSkillEvidence('listening', {
                  accuracyPct: 80,
                  weight: 1,
                  countDaily: true,
                }).catch(() => {});
              }
            }
          }}
        />
      ) : viewMode === "profile" ? <div className="pb-[calc(5.5rem+env(safe-area-inset-bottom))]"><Profile
        onExit={handleExitToOrigin}
        user={user}
        auth={auth}
        accessRole={accessRole}
        isAdmin={accessRole === 'admin'}
        initialSection={profileInitialSection}
        studiedCardsCount={studiedCardsCount}
        masteredCardsCount={masteredCardsCount}
        unlockedCardsCount={Object.keys(unlockedCards || {}).length}
        totalCardsCount={totalUniqueCardsCount}
        canInstallPWA={canInstallPWA}
        onInstallApp={handleInstallApp}
        showWebInstallCard={showWebInstallCard}
        onOpenOnboarding={() => setIsOnboardingOpen(true)}
        onOpenPyramidDiagnostic={() => setIsPyramidDiagnosticOpen(true)}
      /></div> : viewMode === "quiz" ? <DynamicQuiz 
        onExit={handleExitToOrigin} 
        chapters={chapters}
        activeChapterId={activeChapterId}
        activeChapterTitle={activeChapter?.title}
        initialScope={quizInitialScope}
      /> : <>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:bg-amber-400 focus:text-slate-950 focus:px-4 focus:py-2 focus:rounded-xl focus:font-black focus:shadow-lg"
          >
            Saltar al contenido principal
          </a>
          {/* HEADER NAVBAR */}
          <header className="bg-slate-900 text-white shadow-md sticky top-0 z-30 flex-shrink-0 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div className="max-w-7xl mx-auto px-3 sm:px-4 pb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleGoHome}
                aria-label="Ir al Inicio y Guía de Estudio"
                className="flex items-center gap-2 sm:gap-3 text-left min-w-0 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-xl p-1 -m-1 transition"
              >
                <div className="bg-amber-400 group-hover:bg-amber-300 text-slate-950 p-1.5 sm:p-2 rounded-lg shrink-0 transition">
                  <GraduationCap size={22} className="sm:w-[24px] sm:h-[24px]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl font-black tracking-tight leading-tight whitespace-nowrap text-white">
                    DeutschMeister <span className="text-amber-400">PRO</span>
                  </h1>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-tight whitespace-nowrap">
                    A1–B1 · Alemán Integral
                  </p>
                </div>
              </button>

              {/* 3 ACCIONES COMPACTAS: AYUDA, PERFIL Y MENÚ */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openHelpCenter('start')}
                  className="min-h-[44px] min-w-[44px] bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 p-2 rounded-xl transition flex items-center justify-center shadow-sm cursor-pointer"
                  aria-label="Centro de Ayuda y Guías"
                  title="Centro de Ayuda y Guías"
                >
                  <HelpCircle size={19} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenSpecialView('profile')}
                  className="min-h-[44px] min-w-[44px] bg-slate-800 hover:bg-slate-700 text-blue-300 hover:text-white p-2 rounded-xl border border-slate-700 transition flex items-center justify-center shadow-sm cursor-pointer"
                  aria-label="Perfil"
                  title="Perfil"
                >
                  <User size={19} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(true)}
                  className="min-h-[44px] min-w-[44px] bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white p-2 rounded-xl border border-slate-700 transition flex items-center justify-center shadow-sm cursor-pointer"
                  aria-label="Abrir menú"
                  title="Abrir menú"
                >
                  <Menu size={19} aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          {/* SIDEBAR DRAWER MENÚ DESLIZABLE */}
          {isMenuOpen && <>
              <div onClick={() => setIsMenuOpen(false)} aria-hidden="true" className="fixed inset-0 bg-slate-950/60 z-40 transition-opacity animate-in fade-in duration-200" />
              <aside ref={drawerRef} role="dialog" aria-modal="true" aria-label="Menú principal de navegación" tabIndex={-1} className="fixed inset-y-0 left-0 w-[88vw] sm:w-80 md:w-96 max-w-sm bg-slate-900 text-slate-100 z-50 shadow-2xl flex flex-col transform transition-transform duration-300 animate-in slide-in-from-left">
                {/* Cabecera del Menú */}
                <div className="px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] border-b border-slate-800 flex justify-between items-center bg-slate-950">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="text-yellow-400" size={22} aria-hidden="true" />
                    <span className="font-bold text-sm text-white tracking-wide">Navegación DM A1–B1</span>
                  </div>
                  <button type="button" onClick={() => setIsMenuOpen(false)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white p-1 rounded-lg transition cursor-pointer" aria-label="Cerrar menú">
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>

                <nav aria-label="Menú lateral de navegación" className="flex-1 overflow-y-auto custom-scrollbar p-3.5 space-y-3">
                  {/* ZONA 1: Inicio y Mi Ruta */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/50">
                    <button
                      type="button"
                      onClick={() => toggleDrawerZone('home')}
                      aria-expanded={openDrawerZones.home}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 font-bold text-xs text-slate-200 uppercase tracking-wider hover:bg-slate-800/50 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Home size={15} className="text-amber-400 shrink-0" />
                        <span>Inicio y Mi Ruta</span>
                      </span>
                      <ChevronRight size={16} className={`transform transition-transform ${openDrawerZones.home ? 'rotate-90' : ''}`} />
                    </button>
                    {openDrawerZones.home && (
                      <div className="p-2 space-y-2 border-t border-slate-800/70 bg-slate-950/30">
                        <button
                          type="button"
                          onClick={handleGoHome}
                          className={`w-full min-h-[44px] py-2.5 px-3 rounded-lg font-bold transition flex items-center gap-2 text-xs shadow-sm active:scale-95 cursor-pointer border ${
                            isHomeOpen
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-amber-500/20'
                              : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-400/40'
                          }`}
                        >
                          <Home size={16} className="shrink-0" />
                          <span>Inicio y Guía de Estudio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            setIsOnboardingOpen(true);
                          }}
                          className="w-full min-h-[44px] py-2.5 px-3 rounded-lg font-bold bg-slate-800/80 hover:bg-slate-800 text-amber-200 border border-slate-700 transition flex items-center gap-2 text-xs cursor-pointer"
                        >
                          <Compass size={16} className="text-amber-400 shrink-0" />
                          <span>Diagnóstico Inicial</span>
                        </button>
                        <div className="pt-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1 flex items-center gap-1.5">
                            <Layers size={12} className="text-indigo-400" />
                            <span>Método de aprendizaje</span>
                          </div>
                          <div role="group" aria-label="Cambiar método en el menú" className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
                            <button
                              type="button"
                              aria-pressed={learningMethod !== 'skill_pyramid'}
                              onClick={() => {
                                handleOpenMyRoute({ method: 'official_cefr' });
                              }}
                              className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                learningMethod !== 'skill_pyramid'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Plan Estructurado A1–B1
                            </button>
                            <button
                              type="button"
                              aria-pressed={learningMethod === 'skill_pyramid'}
                              onClick={() => {
                                handleOpenMyRoute({ method: 'skill_pyramid' });
                              }}
                              className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                learningMethod === 'skill_pyramid'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Pirámide 5 Hab.
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ZONA 2: Clases y Vocabulario */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/50">
                    <button
                      type="button"
                      onClick={() => toggleDrawerZone('classes')}
                      aria-expanded={openDrawerZones.classes}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 font-bold text-xs text-slate-200 uppercase tracking-wider hover:bg-slate-800/50 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <GraduationCap size={15} className="text-indigo-400 shrink-0" />
                        <span>Clases y Vocabulario</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 normal-case">
                          20 PDFs
                        </span>
                        <ChevronRight size={16} className={`transform transition-transform ${openDrawerZones.classes ? 'rotate-90' : ''}`} />
                      </div>
                    </button>
                    {openDrawerZones.classes && (
                      <div className="p-2 space-y-2 border-t border-slate-800/70 bg-slate-950/30">
                        <button
                          type="button"
                          onClick={() => handleOpenChapter(22, 'flashcards')}
                          className="w-full min-h-[44px] bg-indigo-900/70 text-indigo-200 border border-indigo-500/30 px-3 py-2 rounded-lg font-bold hover:bg-indigo-800 transition flex items-center justify-between gap-2 text-xs shadow-sm cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <MessageCircle className="text-indigo-400 shrink-0" size={16} />
                            <span className="truncate">Redemittel A1+ (Kap. 22)</span>
                          </span>
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-100 shrink-0">
                            Destacado
                          </span>
                        </button>

                        {/* Sub-acordeón: Plan de Estudios (20 Clases + 20 PDFs) */}
                        <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                          <button
                            type="button"
                            aria-expanded={isPlanOpen}
                            onClick={() => setIsPlanOpen(!isPlanOpen)}
                            className="w-full min-h-[44px] flex items-center justify-between p-2.5 font-bold text-xs text-slate-300 hover:bg-slate-800/40 transition cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <span>🎓 Plan de Estudios</span>
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                                20 PDFs
                              </span>
                            </span>
                            <ChevronRight size={16} className={`transform transition-transform ${isPlanOpen ? 'rotate-90' : ''}`} />
                          </button>
                          {isPlanOpen && (
                            <div className="flex flex-col border-t border-slate-800/50 bg-slate-950/20 p-1.5 space-y-1">
                              {studyPlanModules.map(mod => {
                                const isActive = !isHomeOpen && activeStudyPlanId === mod.id && viewMode === 'studyPlan';
                                const cefr = mod.cefrLevel || 'A1';
                                const cefrPillClass = cefr === 'B1'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : cefr === 'A2'
                                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                                const stageText = mod.stageLabel || (mod.id ? String(mod.id).replace(/(sp_|g_|kap_)/i, 'Módulo ') : 'Sección');
                                return (
                                  <button
                                    key={mod.id}
                                    type="button"
                                    onClick={() => handleOpenStudyPlan(mod.id)}
                                    className={`w-full min-h-[44px] flex items-start gap-2.5 p-2.5 rounded-xl transition-all text-left cursor-pointer ${
                                      isActive
                                        ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40 shadow-sm'
                                        : 'hover:bg-slate-800/60 text-slate-300 border border-transparent'
                                    }`}
                                  >
                                    <span className="mt-0.5 text-amber-400 shrink-0">
                                      <Sparkles size={15} />
                                    </span>
                                    <div className="flex flex-col min-w-0 flex-1 space-y-1">
                                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${cefrPillClass}`}>
                                            {cefr}
                                          </span>
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 truncate">
                                            {stageText}
                                          </span>
                                        </div>
                                        {mod.presentationStoragePath && (
                                          <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/30 shrink-0">
                                            <FileText size={10} />
                                            <span>PDF</span>
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-xs font-medium text-slate-100 leading-snug whitespace-normal break-words">
                                        {mod.title.replace(/^(Capítulo|Kapitel)\s+\d+:\s*/i, '')}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Sub-acordeón: 22 Capítulos (Flashcards / Tablas Maestras) */}
                        <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                          <button
                            type="button"
                            aria-expanded={isTablasOpen}
                            onClick={() => setIsTablasOpen(!isTablasOpen)}
                            className="w-full min-h-[44px] flex items-center justify-between p-2.5 font-bold text-xs text-slate-300 hover:bg-slate-800/40 transition cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <span>📘 22 Capítulos (Tablas y Flashcards)</span>
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                {chapters.length}
                              </span>
                            </span>
                            <ChevronRight size={16} className={`transform transition-transform ${isTablasOpen ? 'rotate-90' : ''}`} />
                          </button>
                          {isTablasOpen && (
                            <div className="space-y-1 py-1 border-t border-slate-800/50 bg-slate-950/20 p-1.5">
                              {chapters.map((chap) => {
                                const isSelected = !isHomeOpen && activeChapterId === chap.id && (viewMode === 'flashcards' || viewMode === 'table');
                                return (
                                  <button
                                    key={chap.id}
                                    type="button"
                                    onClick={() => handleOpenChapter(chap.id, 'flashcards')}
                                    className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all cursor-pointer ${
                                      isSelected
                                        ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                                    }`}
                                  >
                                    <span className="text-lg shrink-0">{chap.emoji || '📚'}</span>
                                    <div className="flex flex-col min-w-0">
                                      <span className={`text-[10px] font-bold uppercase tracking-wider ${isSelected ? 'text-indigo-200' : 'text-indigo-400'}`}>
                                        CAPÍTULO {chap.id}
                                      </span>
                                      <span className="text-xs truncate font-medium">
                                        {chap.title.replace(/^(Capítulo|Kapitel)\s+\d+:\s*/i, '')}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ZONA 3: Practicar (IA, Audio y Labs) */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/50">
                    <button
                      type="button"
                      onClick={() => toggleDrawerZone('practice')}
                      aria-expanded={openDrawerZones.practice}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 font-bold text-xs text-slate-200 uppercase tracking-wider hover:bg-slate-800/50 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles size={15} className="text-emerald-400 shrink-0" />
                        <span>Practicar: IA, Audio y Labs</span>
                      </span>
                      <ChevronRight size={16} className={`transform transition-transform ${openDrawerZones.practice ? 'rotate-90' : ''}`} />
                    </button>
                    {openDrawerZones.practice && (
                      <div className="p-2 space-y-2 border-t border-slate-800/70 bg-slate-950/30">
                        <button
                          type="button"
                          onClick={() => handleOpenSpecialView('driving')}
                          className="w-full min-h-[44px] bg-zinc-900 hover:bg-zinc-800 text-emerald-400 border border-emerald-500/40 px-3 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-xs shadow-sm cursor-pointer"
                        >
                          <Car size={17} />
                          <span>Modo Conducción (Fahrmodus)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenSpecialView('reading')}
                          className="w-full min-h-[44px] bg-emerald-900/60 text-emerald-200 border border-emerald-500/20 px-3 py-2 rounded-lg font-bold hover:bg-emerald-800 transition flex items-center justify-center gap-2 text-xs shadow-sm cursor-pointer"
                        >
                          <BookOpen size={17} />
                          <span>Laboratorio de Lectura (Leselabor)</span>
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenSpecialView('verb_prep_lab')}
                            className="min-h-[44px] bg-sky-950/70 text-sky-200 border border-sky-500/30 py-2 px-2 rounded-lg font-bold hover:bg-sky-900/70 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                          >
                            <Link2 size={14} className="shrink-0" />
                            <span>Verbos + Prep</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenSpecialView('syntax_lab')}
                            className="min-h-[44px] bg-indigo-950/70 text-indigo-200 border border-indigo-500/30 py-2 px-2 rounded-lg font-bold hover:bg-indigo-900/70 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                          >
                            <GitBranch size={14} className="shrink-0" />
                            <span>Sintaxis A2–B1</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenSpecialView('quiz')}
                          className="w-full min-h-[44px] bg-yellow-600 text-slate-900 px-3 py-2 rounded-lg font-bold hover:bg-yellow-500 transition flex items-center justify-center gap-2 text-xs shadow-sm cursor-pointer"
                        >
                          <Gamepad2 size={17} />
                          <span>Quiz Dinámico y Repaso</span>
                        </button>
                        <div className="pt-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                            Suite Conversacional IA
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setTutorNotice(null);
                                setTutorInitialMode('tutor');
                                setIsTutorOpen(true);
                                setIsMenuOpen(false);
                              }}
                              className="min-h-[44px] bg-slate-800 text-yellow-400 border border-yellow-500/20 py-2 px-2 rounded-lg font-bold hover:bg-slate-700 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <Bot size={16} />
                              <span>Tutor IA</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSpecialView('roleplay')}
                              className="min-h-[44px] bg-purple-900/60 text-purple-200 border border-purple-500/20 py-2 px-2 rounded-lg font-bold hover:bg-purple-800 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <Sparkles size={16} />
                              <span>Rol</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSpecialView('call')}
                              className="min-h-[44px] bg-emerald-950 text-emerald-300 border border-emerald-500/30 py-2 px-2 rounded-lg font-bold hover:bg-emerald-900 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <Mic size={16} />
                              <span>Llamada</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSpecialView('photo')}
                              className="min-h-[44px] bg-amber-950 text-amber-300 border border-amber-500/30 py-2 px-2 rounded-lg font-bold hover:bg-amber-900 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <ImagePlus size={16} />
                              <span>Foto</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSpecialView('phrase')}
                              className="min-h-[44px] bg-sky-900/60 text-sky-200 border border-sky-500/20 py-2 px-2 rounded-lg font-bold hover:bg-sky-800 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <MessageCircle size={16} />
                              <span>Frase / Diálogo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSpecialView('podcast')}
                              className="min-h-[44px] bg-violet-900/60 text-violet-200 border border-violet-500/20 py-2 px-2 rounded-lg font-bold hover:bg-violet-800 transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                            >
                              <Headphones size={16} />
                              <span>Pódcasts</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ZONA 4: Exámenes Oficiales */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/50">
                    <button
                      type="button"
                      onClick={() => toggleDrawerZone('exams')}
                      aria-expanded={openDrawerZones.exams}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 font-bold text-xs text-slate-200 uppercase tracking-wider hover:bg-slate-800/50 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Trophy size={15} className="text-purple-400 shrink-0" />
                        <span>Simulacros de Examen</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/30 normal-case">
                          4 PDFs
                        </span>
                        <ChevronRight size={16} className={`transform transition-transform ${openDrawerZones.exams ? 'rotate-90' : ''}`} />
                      </div>
                    </button>
                    {openDrawerZones.exams && (
                      <div className="p-2 space-y-1.5 border-t border-slate-800/70 bg-slate-950/30">
                        {goetheModules.map(pres => {
                          const isActive = !isHomeOpen && activePresentationId === pres.id && viewMode === 'presentation';
                          return (
                            <button
                              key={pres.id}
                              type="button"
                              onClick={() => handleOpenGoetheModule(pres.id)}
                              className={`w-full min-h-[44px] flex items-start gap-2.5 p-2.5 rounded-xl transition-all text-left cursor-pointer ${
                                isActive
                                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40 shadow-sm'
                                  : 'hover:bg-slate-800/60 text-slate-300 border border-transparent'
                              }`}
                            >
                              <span className="mt-0.5 text-amber-400 shrink-0">
                                <PlayCircle size={16} />
                              </span>
                              <div className="flex flex-col min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                                    {pres.id ? String(pres.id).replace(/(sp_|g_|kap_)/i, 'Módulo ') : 'Sección'}
                                  </span>
                                  {pres.presentationStoragePath && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/30 shrink-0">
                                      <FileText size={10} />
                                      <span>PDF</span>
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs font-medium text-slate-100 leading-snug whitespace-normal break-words">
                                  {pres.title.replace(/^(Capítulo|Kapitel)\s+\d+:\s*/i, '')}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => handleOpenSpecialView('long_essay')}
                          className="w-full min-h-[44px] mt-1 bg-indigo-900/60 hover:bg-indigo-800 text-indigo-100 border border-indigo-500/30 px-3 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-xs cursor-pointer"
                        >
                          <Mail size={16} className="shrink-0" />
                          <span>Evaluador de Correos IA</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ZONA 5: Ayuda y Perfil */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/50">
                    <button
                      type="button"
                      onClick={() => toggleDrawerZone('helpProfile')}
                      aria-expanded={openDrawerZones.helpProfile}
                      className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 font-bold text-xs text-slate-200 uppercase tracking-wider hover:bg-slate-800/50 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <HelpCircle size={15} className="text-sky-400 shrink-0" />
                        <span>Ayuda y Perfil</span>
                      </span>
                      <ChevronRight size={16} className={`transform transition-transform ${openDrawerZones.helpProfile ? 'rotate-90' : ''}`} />
                    </button>
                    {openDrawerZones.helpProfile && (
                      <div className="p-2 space-y-2 border-t border-slate-800/70 bg-slate-950/30">
                        <button
                          type="button"
                          onClick={() => openHelpCenter('start')}
                          className="w-full min-h-[44px] bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/35 px-3 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-xs cursor-pointer"
                        >
                          <HelpCircle size={16} className="shrink-0" />
                          <span>Centro de Ayuda y Guías (?)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenSpecialView('profile')}
                          className="w-full min-h-[44px] bg-blue-600 text-white px-3 py-2 rounded-lg font-bold hover:bg-blue-700 transition flex items-center justify-center gap-2 text-xs shadow-sm cursor-pointer"
                        >
                          <User size={16} />
                          <span>Mi Perfil y Modo sin conexión</span>
                        </button>
                        {showWebInstallCard && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMenuOpen(false);
                              handleInstallApp();
                            }}
                            className="w-full min-h-[44px] bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-xs shadow-md active:scale-95 cursor-pointer"
                          >
                            <Download size={16} />
                            <span>Instalar App en este Dispositivo</span>
                          </button>
                        )}
                        {accessRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleOpenSpecialView('profile', { section: 'admin' })}
                            className="w-full min-h-[44px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/35 px-3 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-xs cursor-pointer"
                          >
                            <ShieldCheck size={16} className="shrink-0" />
                            <span>Control de Accesos Admin</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </nav>
              </aside>
            </>}

          <main id="main-content" tabIndex={-1} className="flex-1 w-full max-w-7xl mx-auto px-4 py-6 flex flex-col gap-6 relative">
        
        {/* CONTENT AREA */}
        <section className={`flex-1 w-full min-w-0 relative ${isBottomNavVisible ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]' : 'pb-12'}`}>
          <Suspense fallback={
            <div className="flex h-[70svh] items-center justify-center w-full">
              <div className="animate-pulse flex flex-col items-center gap-3">
                <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
                <p className="text-slate-500 font-medium">Cargando módulo...</p>
              </div>
            </div>
          }>
          
          {phaseBannerNotice && !isHomeOpen && (
            <div className="bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-2xl px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
              <span>{phaseBannerNotice}</span>
              <button
                type="button"
                onClick={() => setPhaseBannerNotice(null)}
                className="text-indigo-700 hover:bg-indigo-100 p-1 rounded-lg shrink-0 cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* VISTA: INICIO Y CENTRO DE MANDO PEDAGÓGICO 🏠 */}
          {isHomeOpen && searchTerm.trim() === "" && !["roleplay", "call", "phrase", "podcast", "reading", "verb_prep_lab", "syntax_lab", "transcription", "serialized_book", "long_essay", "shadowing", "real_missions", "my_route", "search"].includes(viewMode) && (
            <HomeDashboard
              user={user}
              chapters={chapters}
              studyPlanModules={studyPlanModules}
              goetheModules={goetheModules}
              lastActivity={lastActivity}
              streakSummary={streakSummary}
              srsStats={srsStats}
              oralImmersionState={oralImmersionState}
              learningProfile={learningProfile}
              completedModuleIds={completedModuleIds}
              onStartSrsReview={handleStartSrsReview}
              onOpenChapter={handleOpenChapter}
              onOpenStudyPlan={handleOpenStudyPlan}
              onOpenGoetheModule={handleOpenGoetheModule}
              onOpenSpecialView={handleOpenSpecialView}
              onOpenSubcategorySheet={setActiveSubcategorySheet}
              onExecuteDesktopAction={handleDesktopAction}
            />
          )}

          {/* VISTA: BUSCAR GLOBAL 🔍 */}
          {viewMode === "search" && (
            <GlobalSearchView
              chapters={chapters}
              searchTerm={searchTerm}
              onChangeSearchTerm={setSearchTerm}
              onOpenChapter={handleOpenChapter}
              onOpenResultsInView={(mode) => {
                if (isHomeOpen) returnToHomeRef.current = true;
                setActivePresentationId(null);
                setActiveStudyPlanId(null);
                setVocabTierFilter(null);
                setIsHomeOpen(false);
                setViewMode(mode === 'table' ? 'table' : 'flashcards');
              }}
              onSpeakText={speakText}
            />
          )}

          {/* VISTA: MI RUTA 🧭 */}
          {viewMode === "my_route" && (
            <MyRouteView
              chapters={chapters}
              studyPlanModules={studyPlanModules}
              goetheModules={goetheModules}
              studiedCardsCount={studiedCardsCount}
              masteredCardsCount={masteredCardsCount}
              totalUniqueCardsCount={totalUniqueCardsCount}
              streakSummary={streakSummary}
              skillProgress={skillProgress}
              srsStats={srsStats}
              completedModuleIds={completedModuleIds}
              studiedCardIds={studiedCardIds}
              learningMethod={learningMethod}
              onChangeLearningMethod={handleChangeLearningMethod}
              pyramidState={skillPyramidState}
              pyramidMetrics={pyramidMetrics}
              grammarBridge={grammarBridge}
              onChangePyramidSpecialty={handleChangePyramidSpecialty}
              onLaunchPyramidAction={handleLaunchPyramidAction}
              onManualValidatePyramidStep={handleManualValidatePyramidStep}
              onOpenPyramidDiagnostic={() => setIsPyramidDiagnosticOpen(true)}
              onOpenOnboarding={() => setIsOnboardingOpen(true)}
              onStartSrsReview={handleStartSrsReview}
              onOpenChapter={handleOpenChapter}
              onOpenStudyPlan={handleOpenStudyPlan}
              onOpenGoetheModule={handleOpenGoetheModule}
              onOpenSpecialView={handleOpenSpecialView}
              onOpenHelpCenter={openHelpCenter}
              initialExplorerTab={myRouteExplorerPreset.tab}
              focusExplorerNonce={myRouteExplorerPreset.nonce}
            />
          )}

          {/* VISTA: SIMULADOR DE ROL IA & MODO LLAMADA HANDS-FREE 📞✨ */}
          {(viewMode === "roleplay" || viewMode === "call") && (
            <div className="pt-[max(0.75rem,env(safe-area-inset-top))]">
              <RoleplaySimulator
                key={`${viewMode}_${roleplayInitialScenarioId || 'default'}`}
                initialMode={viewMode === "call" ? "call" : "roleplay"}
                initialScenarioId={roleplayInitialScenarioId}
                onOpenRecommendedLab={handleOpenRecommendedLab}
                onRegisterBackHandler={registerSubmodalBackHandler}
                onExit={handleExitToOrigin}
              />
            </div>
          )}

          {/* VISTA: MODO FRASE & DIÁLOGO GUIADO (SATZKLAMMER + TURNOS) 💬 */}
          {viewMode === "phrase" && (
            <PhraseDialogueTrainer onExit={handleExitToOrigin} />
          )}

          {/* VISTA: MICRO-PÓDCASTS OFFLINE KARAOKE + WSOLA 🎙️ */}
          {viewMode === "podcast" && (
            <MicroPodcastPlayer
              key={`podcast_${podcastLaunchPreset.subtitleMode}_${podcastLaunchPreset.speed || 'saved'}`}
              initialSubtitleMode={podcastLaunchPreset.subtitleMode}
              initialSpeed={podcastLaunchPreset.speed}
              onExit={handleExitToOrigin}
            />
          )}

          {/* VISTA: COMPRENSIÓN LECTORA IA 📖 */}
          {viewMode === "reading" && <ReadingComprehension onExit={handleExitToOrigin} onOpenHelp={openHelpCenter} />}

          {/* VISTAS PIRÁMIDE FASE 2 (Lazy-loaded) */}
          {viewMode === "transcription" && (
            <TranscriptionPad
              chapters={chapters}
              technicalSpecialty={skillPyramidState?.technicalSpecialty || 'elektro_solar'}
              transcriptionMinutes={skillPyramidState?.transcriptionMinutes || 0}
              onLogMinutes={handleLogTranscriptionMinutes}
              onExit={handleExitToOrigin}
            />
          )}

          {viewMode === "serialized_book" && (
            <SerializedBookReader
              key={`book_${serializedBookLength}_${skillPyramidState?.technicalSpecialty || 'elektro_solar'}`}
              initialBookLength={serializedBookLength}
              technicalSpecialty={skillPyramidState?.technicalSpecialty || 'elektro_solar'}
              serializedEpisodesRead={skillPyramidState?.serializedEpisodesRead || 0}
              onEpisodeCompleted={handleSerializedEpisodeCompleted}
              onExit={handleExitToOrigin}
            />
          )}

          {viewMode === "long_essay" && (
            <div className="max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <EmailSimulator
                key={`essay_${skillPyramidState?.technicalSpecialty || 'elektro_solar'}`}
                initialLevel="B1"
                technicalSpecialty={skillPyramidState?.technicalSpecialty || 'elektro_solar'}
                onEssayEvaluated={handleLongEssayEvaluated}
                onExit={handleExitToOrigin}
              />
            </div>
          )}

          {viewMode === "shadowing" && (
            <ShadowingTrainer
              key={`shadowing_${shadowingInitialTab}`}
              chapters={chapters}
              initialTab={shadowingInitialTab}
              technicalSpecialty={skillPyramidState?.technicalSpecialty || 'elektro_solar'}
              readAloudSessions={skillPyramidState?.readAloudSessions || 0}
              shadowingSessions={skillPyramidState?.shadowingSessions || 0}
              onCompleteReadAloud={handleCompleteReadAloud}
              onCompleteShadowing={handleCompleteShadowing}
              onExit={handleExitToOrigin}
            />
          )}

          {viewMode === "real_missions" && (
            <RealWorldMissionsPanel
              technicalSpecialty={skillPyramidState?.technicalSpecialty || 'elektro_solar'}
              completedMissions={skillPyramidState?.completedMissions || []}
              onToggleMissionComplete={handleToggleRealMission}
              onLaunchRoleplayCall={(mission) => {
                const targetScenarioId =
                  mission?.linkedScenarioId || resolveCallScenarioIdForRealMission(mission?.id);
                handleOpenSpecialView(
                  mission?.suggestedRoleplayMode === 'call' ? 'call' : 'roleplay',
                  { scenarioId: targetScenarioId }
                );
              }}
              onExit={handleExitToOrigin}
            />
          )}

          {/* VISTA: LABORATORIO DE VERBOS + PREPOSICIÓN & DA-/WO- 🔗 */}
          {viewMode === "verb_prep_lab" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs">
                <button
                  type="button"
                  onClick={handleExitToOrigin}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition cursor-pointer"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-700 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-full">
                  Laboratorio A2–B1 · Verbos + Preposición
                </span>
              </div>
              <VerbPrepositionTrainer isModal />
            </div>
          )}

          {/* VISTA: LABORATORIO DE TRANSFORMACIÓN SINTÁCTICA 🔀 */}
          {viewMode === "syntax_lab" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs">
                <button
                  type="button"
                  onClick={handleExitToOrigin}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition cursor-pointer"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>
                <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-full">
                  Laboratorio A2–B1 · Sintaxis &amp; Nebensätze
                </span>
              </div>
              <SyntaxTransformLab isModal />
            </div>
          )}
          
          {/* VISTAS: FLASHCARDS Y TABLA */}
          {(!isHomeOpen || searchTerm.trim() !== "") && (viewMode === "flashcards" || viewMode === "table") && <>
              <div className="mb-6 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                      {searchTerm
                        ? `Búsqueda: "${searchTerm}"`
                        : vocabTierFilter
                          ? vocabTierFilter.label
                          : activeChapter?.title}
                    </h2>
                    <p className="text-slate-500 text-sm mt-1">
                      {selectedCategory !== 'Todas' && !searchTerm && !vocabTierFilter
                        ? `${displayedWords.length} términos en "${selectedCategory}" (${activeChapter?.words?.length || 0} en el capítulo).`
                        : `${displayedWords.length} términos encontrados.`}
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-3 self-start sm:self-auto flex-wrap">
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={handleOpenSearchView}
                        className="min-h-[44px] bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        Editar búsqueda
                      </button>
                    )}
                    {vocabTierFilter && !searchTerm && (
                      <button
                        type="button"
                        onClick={() => setVocabTierFilter(null)}
                        className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 px-3 py-2 rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap"
                      >
                        Ver capítulo normal
                      </button>
                    )}
                    {/* BOTÓN CUENTO IA (GEMINI API) ✨ */}
                    <button onClick={() => generateStory()} disabled={storyState?.loading} className="bg-gradient-to-r from-blue-500 to-indigo-600 text-white px-4 py-2 rounded-lg font-bold hover:opacity-90 transition flex items-center gap-2 shadow-sm whitespace-nowrap">
                      {storyState?.loading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                      Cuento IA ✨
                    </button>

                    <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                      <button type="button" onClick={() => setViewMode("flashcards")} className={`px-4 py-2 rounded-md font-medium text-sm flex items-center gap-2 transition cursor-pointer ${viewMode === "flashcards" ? 'bg-white shadow text-blue-700 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}>
                        <LayoutGrid size={16} aria-hidden="true" /> Flashcards
                      </button>
                      <button type="button" onClick={() => setViewMode("table")} className={`px-4 py-2 rounded-md font-medium text-sm flex items-center gap-2 transition cursor-pointer ${viewMode === "table" ? 'bg-white shadow text-blue-700 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}>
                        <List size={16} aria-hidden="true" /> Tabla
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => openHelpCenter('tools', 'flashcards')}
                      aria-label="Ayuda sobre Flashcards 3D y Tablas Maestras"
                      title="Ayuda sobre Flashcards y Tablas"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center transition cursor-pointer"
                    >
                      <HelpCircle size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* FILTRO POR CATEGORÍA EN PÍLDORAS */}
                {!searchTerm && !vocabTierFilter && categories.length > 2 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-3 border-t border-slate-100 mt-3 scrollbar-thin">
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
                      <Filter size={12} aria-hidden="true" /> Categoría:
                    </span>
                    {categories.map(cat => {
                      const isCatActive = selectedCategory === cat;
                      const count = cat === 'Todas'
                        ? (activeChapter?.words?.length || 0)
                        : (activeChapter?.words?.filter(w => w.category === cat).length || 0);
                      return (
                        <button
                          key={cat}
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3 py-1 rounded-full text-xs transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                            isCatActive
                              ? 'bg-indigo-600 text-white shadow-sm font-semibold'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800'
                          }`}
                        >
                          <span>{cat}</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                            isCatActive ? 'bg-indigo-700 text-white' : 'bg-slate-200 text-slate-600'
                          }`}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* RENDER FLASHCARDS */}
              {viewMode === "flashcards" && <>
                  {displayedWords.length > 0 && <div className="flex justify-end gap-2 mb-4">
                       <button onClick={revealAll} className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded-md font-semibold transition">Revelar todo</button>
                       <button onClick={hideAll} className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded-md font-semibold transition">Ocultar todo</button>
                     </div>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                {displayedWords.map((word, index) => {
                  const isRevealed = revealedCards[index];
                  const safeId = getSafeId(word.de).substring(0, 150);
                  return <PresentationVocabCard key={`${safeId}_${word.category || index}`} wordObj={{
                    ...word,
                    chapter: searchTerm ? word.chapter : undefined
                  }} cardImages={cardImages} regeneratedImages={unlockedCards} generateCardImage={generateCardImage} isImageLoading={isImageLoading} openAiTutor={openAiTutor} setFullscreenImage={setFullscreenImage} unlockedCards={unlockedCards} speakText={speakText} lazyLoadImage={lazyLoadImage} isRevealed={isRevealed} />;
                })}
              </div>
            </>}

          {/* RENDER TABLA */}
          {viewMode === "table" && <div className="animate-in fade-in pb-10">
               {Object.entries(groupWordsByCategory(displayedWords)).map(([category, words], catIdx) => <div key={catIdx} className="mb-8">
                  {category !== "General" && <h3 className="text-lg font-bold text-slate-700 mb-3 border-b-2 border-blue-200 pb-2">{category}</h3>}
                  <div className="w-full overflow-x-auto scrollbar-thin rounded-xl border border-slate-200 shadow-sm bg-white">
                    <table className="w-full min-w-[600px] text-left border-collapse">
                      <thead className="sticky top-0 bg-slate-100 z-10">
                        <tr className="border-b border-slate-200 text-slate-700 text-sm uppercase tracking-wider">
                          <th className="px-4 py-3 font-bold">Expresión en Alemán</th>
                          <th className="px-4 py-3 font-bold">Pronunciación</th>
                          <th className="px-4 py-3 font-bold text-center">Traducción</th>
                          <th className="px-4 py-3 font-bold">Contexto</th>
                          <th className="px-4 py-3 font-bold">Plural / Régimen</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {words.map((word, idx) => {
                        const getTypeBadgeClass = w => {
                          const de = (w.de || "").toLowerCase();
                          const type = w.type || "";
                          if (de.startsWith("der ") || type.includes("Masc")) return "bg-blue-100 text-blue-800 border-blue-200";
                          if (de.startsWith("die ") || type.includes("Fem")) return "bg-red-100 text-red-800 border-red-200";
                          if (de.startsWith("das ") || type.includes("Neutro") || type.includes("Neut")) return "bg-green-100 text-green-800 border-green-200";
                          if (type.includes("Verbo")) return "bg-yellow-100 text-yellow-800 border-yellow-200";
                          return "bg-slate-100 text-slate-800 border-slate-200";
                        };
                        return <tr key={idx} className="hover:bg-slate-50 transition-colors border-b border-slate-100">
                              <td className="px-4 py-3 flex items-center justify-between gap-3 align-middle">
                                {(() => {
                                  if (word.audioDe) {
                                    const parts = (word.de || "").split(/(\([^)]+\))/g);
                                    return (
                                      <>
                                        <div className="flex flex-col min-w-0" lang="de">
                                          <span className="font-bold text-slate-800 leading-tight">
                                            {parts.map((part, pIdx) =>
                                              part.startsWith("(") && part.endsWith(")") ? (
                                                <span key={pIdx} className="text-indigo-700 font-semibold">{part}</span>
                                              ) : (
                                                part
                                              )
                                            )}
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          aria-label={`Escuchar ${word.audioDe || word.de}`}
                                          onClick={e => {
                                            e.stopPropagation();
                                            playGermanAudio(word.audioDe || splitGermanTitle(word.de).main, { type: "vocab", voice: "Charon" });
                                          }}
                                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-lg p-1 transition-transform hover:scale-105 shrink-0 cursor-pointer"
                                        >
                                          <Volume2 size={16} aria-hidden="true" />
                                        </button>
                                      </>
                                    );
                                  }
                                  const { main, code } = splitGermanTitle(word.de);
                                  return (
                                    <>
                                      <div className="flex flex-col min-w-0" lang="de">
                                        <span className="font-bold text-slate-800 leading-tight">{main}</span>
                                        {code && (
                                          <span className="text-xs text-slate-600 font-normal mt-0.5 tracking-normal">
                                            {code}
                                          </span>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        aria-label={`Escuchar ${main || word.de}`}
                                        onClick={e => {
                                          e.stopPropagation();
                                          playGermanAudio(word.audioDe || main || word.de, { type: "vocab", voice: "Charon" });
                                        }}
                                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-lg p-1 transition-transform hover:scale-105 shrink-0 cursor-pointer"
                                      >
                                        <Volume2 size={16} aria-hidden="true" />
                                      </button>
                                    </>
                                  );
                                })()}
                              </td>
                              <td className="px-4 py-3 text-slate-500 font-mono text-sm align-middle">
                                {word.pron ? `/${word.pron}/` : "-"}
                              </td>
                              <td className="px-4 py-3 text-center align-middle">
                                {(() => {
                                  const { main, sub } = splitParentheticalText(word.es);
                                  return (
                                    <div className="flex flex-col items-center">
                                      <span className="font-medium text-slate-700 leading-tight">{main}</span>
                                      {sub && (
                                        <span className="text-xs text-slate-500 font-normal mt-0.5 tracking-normal">
                                          {sub}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                                <span className={`inline-block px-2.5 py-0.5 mt-1 rounded-full text-xs font-semibold border ${getTypeBadgeClass(word)}`}>{word.type}</span>
                              </td>
                              <td className="px-4 py-3 text-slate-600 max-w-xs md:max-w-md align-middle">
                                {word.exampleSentenceDe ? <>
                                    <span lang="de" className="text-sm text-slate-800 italic block">💬 {word.exampleSentenceDe}</span>
                                    {word.exampleSentenceEs && <span className="text-xs text-slate-600 block mt-1">{word.exampleSentenceEs}</span>}
                                  </> : <span className="text-slate-600" aria-label="Sin ejemplo">---</span>}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap align-middle text-center">
                                {(() => {
                              if (word.regimen) {
                                const reg = word.regimen;
                                if (reg.includes("Akkusativ")) {
                                  return <span className="font-bold text-blue-700">{reg}</span>;
                                } else if (reg.includes("Dativo") || reg.includes("⚠️")) {
                                  return <span className="font-bold text-amber-800">{reg}</span>;
                                } else {
                                  return <span className="font-semibold text-slate-700">{reg}</span>;
                                }
                              }
                              if (word.plural) {
                                const pluralClean = word.plural.replace(/Plural:\s*/i, "").trim();
                                return <span lang="de" className="font-bold text-slate-800">{pluralClean}</span>;
                              }
                              return <span className="text-slate-600 font-normal text-xs font-mono" aria-label="Sin plural ni régimen">---</span>;
                            })()}
                              </td>
                            </tr>;
                      })}
                      </tbody>
                    </table>
                  </div>
                </div>)}
            </div>}

          {displayedWords.length === 0 && <div className="py-16 text-center text-slate-400 bg-white rounded-xl border-2 border-dashed border-slate-200">
              <Search size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-lg font-medium text-slate-500">No se encontraron palabras.</p>
            </div>}

          {/* MODAL DEL CUENTO IA (MÁXIMO 3 CUENTOS PERSISTENTES POR TABLA MAESTRA) */}
          {storyState.isOpen && (
            <Suspense fallback={null}>
              <StoryModal
                storyState={storyState}
                activeChapter={activeChapter}
                chapters={chapters}
                initialSubtitleMode={
                  learningMethod === 'skill_pyramid'
                    ? (pyramidMetrics?.effectiveLevels?.listening || 1) >= 3
                      ? 'hidden'
                      : (pyramidMetrics?.effectiveLevels?.listening || 1) === 2
                        ? 'blur'
                        : 'full'
                    : 'full'
                }
                onClose={closeStoryModal}
                onSelectSlot={handleSelectChapterStorySlot}
                onCreateNewStory={() => handleCreateNewChapterStory(storyState.stories)}
              />
            </Suspense>
          )}
        </>}
    </Suspense>
    </section>
  </main>
  </>
  }

    {/* --- PANEL LATERAL: TUTOR IA & MODO FOTO --- */}
    {isTutorOpen && (
      <Suspense fallback={null}>
        <TutorChat
          isOpen={isTutorOpen}
          onClose={() => {
            setIsTutorOpen(false);
            setTutorNotice(null);
            setTutorInitialMode('tutor');
          }}
          initialMode={tutorInitialMode}
          isFullscreen={isTutorFullscreen}
          setIsFullscreen={setIsTutorFullscreen}
          chatMessages={chatMessages}
          chatInput={chatInput}
          setChatInput={setChatInput}
          sendChatMessage={sendChatMessage}
          isChatLoading={isChatLoading}
          chatEndRef={chatEndRef}
          user={user}
          externalNotice={tutorNotice}
          onClearChat={handleClearChatHistory}
        />
      </Suspense>
    )}

    {activePdfPresentation && (
      <Suspense
        fallback={
          <div className="fixed inset-0 z-[95] bg-slate-950/90 text-white flex flex-col items-center justify-center p-6 gap-3">
            <Loader2 className="animate-spin text-amber-400" size={34} />
            <span className="text-sm font-bold text-slate-200">Cargando visor PDF seguro...</span>
          </div>
        }
      >
        <SecurePdfViewerModal
          title={activePdfPresentation.title}
          storagePath={activePdfPresentation.storagePath}
          uid={user?.uid}
          onClose={() => setActivePdfPresentation(null)}
        />
      </Suspense>
    )}

    {fullscreenImage && (() => {
        const rawFullscreenVal =
          typeof fullscreenImage === "string"
            ? fullscreenImage
            : fullscreenImage?.url || "";
        const fullscreenAltText =
          typeof fullscreenImage === "object" && fullscreenImage?.alt
            ? `Ilustración ampliada de ${fullscreenImage.alt}`
            : "Ilustración ampliada de vocabulario";
        const resolvedFullscreenSrc =
          typeof rawFullscreenVal === "string" &&
          (rawFullscreenVal.startsWith("blob:") ||
            rawFullscreenVal.startsWith("http") ||
            rawFullscreenVal.startsWith("data:") ||
            rawFullscreenVal.startsWith("/"))
            ? rawFullscreenVal
            : typeof rawFullscreenVal === "string"
              ? `data:image/jpeg;base64,${rawFullscreenVal}`
              : "";
        const isFullscreenVideo =
          typeof resolvedFullscreenSrc === "string" &&
          (resolvedFullscreenSrc.includes(".mp4") ||
            resolvedFullscreenSrc.startsWith("data:video/"));
        return (
          <div
            ref={lightboxRef}
            role="dialog"
            aria-modal="true"
            aria-label="Vista ampliada de imagen"
            tabIndex={-1}
            className="fixed inset-0 z-[100] bg-slate-900/95 flex items-center justify-center p-4"
            onClick={() => setFullscreenImage(null)}
          >
            <div className="relative max-w-5xl max-h-[100svh] w-full h-full flex flex-col items-center justify-center">
              <button
                type="button"
                aria-label="Cerrar vista ampliada"
                onClick={e => {
                  e.stopPropagation();
                  setFullscreenImage(null);
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute top-4 right-4 text-white bg-slate-800 hover:bg-slate-700 p-2 rounded-full transition-colors z-[110] cursor-pointer"
              >
                <X size={24} aria-hidden="true" />
              </button>
              {isFullscreenVideo ? (
                <video
                  src={resolvedFullscreenSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl"
                  onClick={e => e.stopPropagation()}
                />
              ) : (
                <img
                  src={resolvedFullscreenSrc}
                  alt={fullscreenAltText}
                  className="max-w-full max-h-[90svh] object-contain rounded-2xl shadow-2xl p-2 cursor-zoom-out bg-white"
                  onClick={e => e.stopPropagation()}
                />
              )}
            </div>
          </div>
        );
      })()}

    {/* Modal con instrucciones para iOS Safari / Instalación manual */}
    {showInstallInstructionsModal && (
      <InstallInstructionsModal
        isOpen={showInstallInstructionsModal}
        onClose={() => setShowInstallInstructionsModal(false)}
      />
    )}

    {/* Modal de Onboarding Guiado & Mini-Diagnóstico CEFR A1-B1 */}
    {isOnboardingOpen && (
      <Suspense fallback={null}>
        <OnboardingModal
          isOpen={isOnboardingOpen}
          initialProfile={learningProfile}
          initialLearningMethod={learningMethod}
          onSaveProfile={handleSaveLearningProfile}
          onSelectLearningMethod={handleChangeLearningMethod}
          onDismiss={handleDismissOnboarding}
        />
      </Suspense>
    )}

    {/* Modal de Diagnóstico Inicial de Pirámide (5 Habilidades) */}
    {isPyramidDiagnosticOpen && (
      <Suspense fallback={null}>
        <PyramidDiagnosticModal
          isOpen={isPyramidDiagnosticOpen}
          initialState={skillPyramidState}
          onComplete={handleCompletePyramidDiagnostic}
          onSkip={handleSkipPyramidDiagnostic}
          onDismiss={() => setIsPyramidDiagnosticOpen(false)}
        />
      </Suspense>
    )}

    {/* Centro de Ayuda Interactivo (React.lazy) */}
    {helpCenterState.isOpen && (
      <Suspense fallback={null}>
        <HelpCenterModal
          isOpen={helpCenterState.isOpen}
          initialTab={helpCenterState.tab}
          initialTopicId={helpCenterState.topicId}
          onClose={() => setHelpCenterState((prev) => ({ ...prev, isOpen: false }))}
          onExecuteAction={handleHelpAction}
          onReplayTour={handleReplayWelcomeTour}
        />
      </Suspense>
    )}

    {/* Tour de Bienvenida Opcional de 3 Pasos (React.lazy) */}
    {isWelcomeTourOpen && accessStatus === 'approved' && (
      <Suspense fallback={null}>
        <WelcomeTourModal
          isOpen={isWelcomeTourOpen}
          onComplete={handleDismissWelcomeTour}
          onSkip={handleDismissWelcomeTour}
          onOpenHelp={(tab = 'start') => {
            handleDismissWelcomeTour();
            openHelpCenter(tab);
          }}
        />
      </Suspense>
    )}
    {/* Panel inferior accesible de subcategorías del escritorio (React.lazy) */}
    {activeSubcategorySheet && (
      <Suspense fallback={null}>
        <HomeSubcategorySheet
          isOpen={Boolean(activeSubcategorySheet)}
          item={activeSubcategorySheet}
          onClose={() => setActiveSubcategorySheet(null)}
          onSelectAction={handleDesktopAction}
        />
      </Suspense>
    )}
    {/* Barra de navegación inferior fija (oculta automáticamente en vistas inmersivas) */}
    {isBottomNavVisible && (
      <BottomNavBar activeTab={activeBottomTab} onSelectTab={handleBottomNavSelect} />
    )}
</div></Suspense>;
}
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  PhoneCall,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  MISSION_CATEGORIES,
  REAL_WORLD_MISSIONS,
} from '../data/pyramidMissionsCatalog';
import { resolveCallScenarioIdForRealMission } from '../data/callImmersionMissions';
import { playGermanAudio, stopCurrentAudio } from '../services/aiAudioService';
import { recordDailyStudyActivity } from '../utils/helpers';
import { getTechnicalSpecialtyById } from '../utils/skillPyramidEngine';

const MISSION_NOTES_KEY = 'dm_mission_notes_v1';

const loadMissionNotes = () => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MISSION_NOTES_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch {
    // Ignorar storage inválido
  }
  return {};
};

export default function RealWorldMissionsPanel({
  technicalSpecialty = 'elektro_solar',
  completedMissions = [],
  onToggleMissionComplete,
  onLaunchRoleplayCall,
  onExit,
}) {
  const [selectedCat, setSelectedCat] = useState('all');
  const [onlyPending, setOnlyPending] = useState(false);
  const [notesByMission, setNotesByMission] = useState(() => loadMissionNotes());
  const [playingPhrase, setPlayingPhrase] = useState(null);
  const audioAbortRef = useRef(null);

  useEffect(() => {
    return () => {
      audioAbortRef.current?.abort();
      stopCurrentAudio();
    };
  }, []);

  const completedSet = useMemo(() => new Set(completedMissions || []), [completedMissions]);
  const spec = getTechnicalSpecialtyById(technicalSpecialty);

  const visibleMissions = useMemo(() => {
    return REAL_WORLD_MISSIONS.filter((m) => {
      if (onlyPending && completedSet.has(m.id)) return false;
      if (selectedCat === 'all') return true;
      if (selectedCat === 'specialty') return m.specialtyId === technicalSpecialty;
      return m.category === selectedCat;
    });
  }, [selectedCat, onlyPending, completedSet, technicalSpecialty]);

  const updateMissionMeta = (missionId, patch) => {
    setNotesByMission((prev) => {
      const next = {
        ...prev,
        [missionId]: {
          confidence: prev[missionId]?.confidence || 3,
          note: prev[missionId]?.note || '',
          ...patch,
        },
      };
      try {
        localStorage.setItem(MISSION_NOTES_KEY, JSON.stringify(next));
      } catch {
        // Ignorar errores de cuota
      }
      return next;
    });
  };

  const handlePlayPhrase = (phraseDe) => {
    if (!phraseDe) return;
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setPlayingPhrase(phraseDe);
    playGermanAudio(phraseDe, {
      voice: 'Charon',
      type: 'sentence',
      signal: controller.signal,
      onEnd: () => {
        if (!controller.signal.aborted) setPlayingPhrase(null);
      },
      onError: () => {
        if (!controller.signal.aborted) setPlayingPhrase(null);
      },
    }).catch(() => {
      if (!controller.signal.aborted) setPlayingPhrase(null);
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-4 animate-in fade-in duration-200">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              audioAbortRef.current?.abort();
              stopCurrentAudio();
              onExit?.();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Volver</span>
          </button>

          <span className="text-xs font-black px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
            Completadas: {completedSet.size} / {REAL_WORLD_MISSIONS.length}
          </span>
        </div>

        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-700">
            <MapPin size={13} aria-hidden="true" />
            <span>Habla Escalón 4 · Cima de la Pirámide</span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Misiones de Inmersión en la Vida Real (En Alemania)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Ensaya antes con Llamada IA o Roleplay y marca tus logros reales fuera de pantalla. Especialidad activa:{' '}
            <strong>{spec.shortLabel}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar misiones">
            {MISSION_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selectedCat === cat.id}
                onClick={() => setSelectedCat(cat.id)}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  selectedCat === cat.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={onlyPending}
            onClick={() => setOnlyPending((v) => !v)}
            className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
              onlyPending
                ? 'bg-amber-100 text-amber-950 border-amber-300'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            Solo pendientes
          </button>
        </div>
      </div>

      {/* Tarjetas de Misión */}
      <div className="space-y-3">
        {visibleMissions.length === 0 && (
          <div className="p-6 rounded-2xl bg-white border border-dashed border-slate-300 text-center text-xs sm:text-sm text-slate-500">
            No hay misiones pendientes en este filtro.
          </div>
        )}

        {visibleMissions.map((mission) => {
          const isDone = completedSet.has(mission.id);
          const meta = notesByMission[mission.id] || { confidence: 3, note: '' };

          return (
            <article
              key={mission.id}
              className={`rounded-2xl border p-4 sm:p-5 shadow-xs space-y-3 ${
                isDone
                  ? 'bg-emerald-50/50 border-emerald-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      Nivel {mission.difficulty}/3
                    </span>
                    {mission.specialtyId && (
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {getTechnicalSpecialtyById(mission.specialtyId).shortLabel}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-black text-slate-900">{mission.titleEs}</h3>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    recordDailyStudyActivity().catch(() => {});
                    await onToggleMissionComplete?.(mission.id);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 hover:bg-emerald-100 text-slate-800 border border-slate-300'
                  }`}
                >
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{isDone ? 'Completada' : 'Marcar completada'}</span>
                </button>
              </div>

              <p className="text-xs sm:text-sm text-slate-600">{mission.contextEs}</p>

              <div className="p-3 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                    Frase objetivo en alemán
                  </div>
                  <p className="text-sm font-bold" lang="de">
                    {mission.goalDe}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePlayPhrase(mission.goalDe)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Volume2
                    size={15}
                    className={playingPhrase === mission.goalDe ? 'animate-pulse text-amber-300' : ''}
                    aria-hidden="true"
                  />
                  <span>Escuchar</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(mission.keyPhrases || []).map((kp) => (
                  <button
                    key={kp.de}
                    type="button"
                    onClick={() => handlePlayPhrase(kp.de)}
                    className="min-h-[44px] p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900" lang="de">
                        {kp.de}
                      </div>
                      <div className="text-[11px] text-slate-500">{kp.es}</div>
                    </div>
                    <Volume2 size={14} className="shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-600">Confianza (1–5):</span>
                  <div className="inline-flex gap-1" role="group" aria-label={`Confianza misión ${mission.titleEs}`}>
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={meta.confidence === lvl}
                        onClick={() => updateMissionMeta(mission.id, { confidence: lvl })}
                        className={`min-h-[36px] min-w-[36px] rounded-lg text-xs font-black border cursor-pointer ${
                          meta.confidence === lvl
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioAbortRef.current?.abort();
                    stopCurrentAudio();
                    onLaunchRoleplayCall?.({
                      ...mission,
                      linkedScenarioId: resolveCallScenarioIdForRealMission(mission.id),
                    });
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {mission.suggestedRoleplayMode === 'call' ? (
                    <PhoneCall size={15} aria-hidden="true" />
                  ) : (
                    <Sparkles size={15} aria-hidden="true" />
                  )}
                  <span>
                    {mission.suggestedRoleplayMode === 'call'
                      ? 'Ensayar en llamada'
                      : 'Ensayar conversación'}
                  </span>
                </button>
              </div>

              <input
                type="text"
                value={meta.note}
                onChange={(e) => updateMissionMeta(mission.id, { note: e.target.value })}
                placeholder="Nota breve personal (ej: lo logré hoy en la Bäckerei sin cambiar al inglés)..."
                aria-label={`Nota para ${mission.titleEs}`}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700"
              />
            </article>
          );
        })}
      </div>
    </div>
  );
}

import { useRef } from 'react';
import {
  BookMarked,
  BookOpen,
  Bot,
  Camera,
  Car,
  ChevronRight,
  Gamepad2,
  GitBranch,
  Headphones,
  Link2,
  Mail,
  MessageCircle,
  Mic,
  PenTool,
  PhoneCall,
  RefreshCw,
  Sparkles,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useAccessibleModal } from '../hooks/useAccessibleModal';

const SUB_ICON_MAP = {
  'refresh-cw': RefreshCw,
  'gamepad-2': Gamepad2,
  'phone-call': PhoneCall,
  sparkles: Sparkles,
  mic: Mic,
  bot: Bot,
  camera: Camera,
  'book-open': BookOpen,
  'book-marked': BookMarked,
  car: Car,
  headphones: Headphones,
  'link-2': Link2,
  'git-branch': GitBranch,
  'pen-tool': PenTool,
  'message-circle': MessageCircle,
  wrench: Wrench,
  mail: Mail,
  trophy: Trophy,
};

const TINT_CLASS_MAP = {
  purple: 'bg-purple-100 text-purple-700',
  amber: 'bg-amber-100 text-amber-800',
  sky: 'bg-sky-100 text-sky-700',
  rose: 'bg-rose-100 text-rose-700',
  emerald: 'bg-emerald-100 text-emerald-700',
  indigo: 'bg-indigo-100 text-indigo-700',
  cyan: 'bg-cyan-100 text-cyan-700',
  teal: 'bg-teal-100 text-teal-700',
  orange: 'bg-orange-100 text-orange-700',
  violet: 'bg-violet-100 text-violet-700',
  slate: 'bg-slate-200 text-slate-800',
};

export default function HomeSubcategorySheet({
  isOpen = false,
  item = null,
  onClose,
  onSelectAction,
}) {
  const sheetRef = useRef(null);
  const active = Boolean(isOpen && item);
  useAccessibleModal(active, sheetRef, onClose);

  if (!active) return null;

  const subItems = Array.isArray(item.items) ? item.items : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-subcategory-sheet-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[85svh] flex flex-col overflow-hidden overscroll-contain animate-in slide-in-from-bottom duration-200 focus:outline-none"
      >
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="home-subcategory-sheet-title"
              className="text-base sm:text-lg font-black text-slate-900 leading-tight"
            >
              {item.sheetTitle || item.label}
            </h2>
            {item.sheetSubtitle && (
              <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                {item.sheetSubtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar opciones"
            title="Cerrar opciones"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 rounded-xl text-slate-600 hover:text-slate-950 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-4 py-3 space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {subItems.map((sub) => {
            const IconComp = SUB_ICON_MAP[sub.iconName] || Sparkles;
            const tintClass = TINT_CLASS_MAP[sub.tint] || TINT_CLASS_MAP.indigo;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => onSelectAction?.(sub.actionId)}
                className="w-full min-h-[56px] p-3 rounded-2xl border border-slate-200 bg-slate-50/60 hover:bg-indigo-50/60 hover:border-indigo-300 flex items-center justify-between gap-3 text-left transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tintClass}`}
                  >
                    <IconComp size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 leading-snug">
                      {sub.title}
                    </div>
                    {sub.description && (
                      <div className="text-xs text-slate-600 leading-snug mt-0.5">
                        {sub.description}
                      </div>
                    )}
                  </div>
                </div>
                <ChevronRight
                  size={18}
                  className="text-slate-400 shrink-0"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

import { memo } from 'react';
import { Home, Route, Search, User } from 'lucide-react';

const NAV_DESTINATIONS = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'search', label: 'Buscar', icon: Search },
  { id: 'my_route', label: 'Mi Ruta', icon: Route },
  { id: 'profile', label: 'Perfil', icon: User },
];

function BottomNavBar({ activeTab = 'home', onSelectTab }) {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="max-w-xl mx-auto grid grid-cols-4 px-2 pt-1.5 gap-1">
        {NAV_DESTINATIONS.map((dest) => {
          const IconComp = dest.icon;
          const isActive = activeTab === dest.id;
          return (
            <button
              key={dest.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab?.(dest.id)}
              className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 px-2 py-1 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                isActive
                  ? 'text-indigo-700 font-black bg-indigo-50/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
              }`}
            >
              <IconComp size={20} strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
              <span className="text-[11px] leading-tight whitespace-nowrap">{dest.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default memo(BottomNavBar);

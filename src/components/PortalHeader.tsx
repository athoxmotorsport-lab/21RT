import { LogOut, ShieldCheck } from 'lucide-react';
import type { AuthSession } from '../types/racing';

export type PortalTab = 'team' | 'racing' | 'standings' | 'media' | 'messages' | 'founder';

interface PortalHeaderProps {
  session: AuthSession;
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  onLogout: () => void;
}

export function PortalHeader({ session, activeTab, onSelectTab, onLogout }: PortalHeaderProps) {
  const navItems: Array<{ id: PortalTab; label: string; founderOnly?: boolean }> = [
    { id: 'team', label: 'Équipe' },
    { id: 'racing', label: 'Courses' },
    { id: 'standings', label: 'Classements' },
    { id: 'media', label: 'Médias' },
    { id: 'messages', label: 'Messagerie' },
    ...(session.role === 'founder' ? [{ id: 'founder' as const, label: 'Fondateur', founderOnly: true }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07070A]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => onSelectTab('team')}
          className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9EE600]"
        >
          <img
            src="./assets/aistudio/logo_21RT_2b9235f6.jpg"
            alt="Twenty-One Racing Team"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded object-contain bg-black"
          />
          <span className="font-display text-xl font-extrabold tracking-wide uppercase text-white whitespace-nowrap shrink-0">
            Twenty-One <span className="text-[#9EE600]">Racing</span>
          </span>
        </button>

        {/* Zone 2: Single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Navigation principale">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9EE600] ${
                  isActive
                    ? item.founderOnly
                      ? 'text-[#FF6A00]'
                      : 'text-[#9EE600]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    className={`absolute inset-x-0 -bottom-[15px] h-0.5 ${
                      item.founderOnly ? 'bg-[#FF6A00]' : 'bg-[#9EE600]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary session action */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden sm:flex items-center gap-2.5 text-right">
            {session.avatar_url ? (
              <img
                src={session.avatar_url}
                alt={session.steam_name}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded border border-white/15 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#14161C] text-xs font-bold text-[#9EE600]">
                {session.steam_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span className="max-w-[130px] truncate">{session.steam_name}</span>
                {session.role === 'founder' && (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FF6A00] shrink-0" aria-label="Fondateur" />
                )}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-slate-400">
                {session.steam_id}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 rounded border border-white/15 bg-[#12141B] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-[#FF6A00]/60 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav className="flex md:hidden items-center gap-2 overflow-x-auto border-t border-white/10 px-4 py-2">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                isActive
                  ? item.founderOnly
                    ? 'bg-[#FF6A00] text-[#07070A]'
                    : 'bg-[#9EE600] text-[#07070A]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

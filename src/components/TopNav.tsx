import React from 'react';
import { Bell, LogOut, Moon, Sun } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
}

interface TopNavProps {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  unreadNotificationsCount: number;
  onOpenNotifications: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
  userName: string;
}

export const TopNav: React.FC<TopNavProps> = ({
  navItems,
  activeTab,
  onSelectTab,
  unreadNotificationsCount,
  onOpenNotifications,
  isDark,
  onToggleTheme,
  onSignOut,
  userName,
}) => {
  const useDedicatedNavRow = navItems.length > 4;

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
      <div
        className={`max-w-[1360px] mx-auto px-6 flex items-center justify-between gap-8 ${
          useDedicatedNavRow ? 'h-14' : 'h-16'
        }`}
      >
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab(navItems[0]?.id || 'dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C4D]"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#0F5C4D] dark:text-teal-400 shrink-0"
          >
            <path
              d="M4 19.5V5.5C4 4.67 4.67 4 5.5 4H12V20H5.5C4.67 20 4 19.33 4 18.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M20 19.5V5.5C20 4.67 19.33 4 18.5 4H12V20H18.5C19.33 20 20 19.33 20 18.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M12 2.5C12.9 3.8 13.5 4.8 13.5 5.6C13.5 6.43 12.83 7.1 12 7.1C11.17 7.1 10.5 6.43 10.5 5.6C10.5 4.8 11.1 3.8 12 2.5Z"
              fill="#C87D16"
            />
          </svg>
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Guruji Education Foundation
          </span>
        </button>

        {/* Zone 2 (Compact role menus): Inline single-line navigation links */}
        {!useDedicatedNavRow && (
          <nav className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0F5C4D] text-[#0F5C4D] dark:border-teal-400 dark:text-teal-300'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Account & Utility Controls */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Notifications"
            className="relative p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="ml-1 font-mono text-[11px] font-semibold text-[#B4690E] dark:text-amber-400 tabular-nums">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title={`Signed in as ${userName}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Dedicated full-size desktop nav row when there are > 4 links (no reduced size, no scrollbar) */}
      {useDedicatedNavRow && (
        <div className="hidden md:block border-t border-slate-200/80 dark:border-slate-800">
          <nav className="max-w-[1360px] mx-auto px-6 py-2 flex flex-wrap items-center gap-x-6 gap-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0F5C4D] text-[#0F5C4D] dark:border-teal-400 dark:text-teal-300'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Mobile secondary nav row */}
      <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 ${
                active
                  ? 'border-[#0F5C4D] text-[#0F5C4D] dark:border-teal-400 dark:text-teal-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};

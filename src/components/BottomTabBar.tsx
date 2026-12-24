import React from 'react';
import {Box, ClipboardList, Inbox, LayoutGrid} from 'lucide-react';

export type BottomNavDestination = 'orders' | 'studio' | 'nesting' | 'inbox';

export interface BottomTabBarProps {
  activeDestination: BottomNavDestination;
  onSelectDestination: (destination: BottomNavDestination) => void;
  inboxBadgeCount: number;
}

interface TabDestinationSpec {
  id: BottomNavDestination;
  href: string;
  label: string;
  icon: React.ComponentType<{className?: string; strokeWidth?: number; 'aria-hidden'?: boolean}>;
}

const DESTINATIONS: TabDestinationSpec[] = [
  {id: 'orders', href: '#orders', label: 'Orders', icon: ClipboardList},
  {id: 'studio', href: '#studio', label: 'Studio', icon: Box},
  {id: 'nesting', href: '#nesting', label: 'Nesting', icon: LayoutGrid},
  {id: 'inbox', href: '#inbox', label: 'Inbox', icon: Inbox},
];

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeDestination,
  onSelectDestination,
  inboxBadgeCount,
}) => {
  const safeBadge = Math.max(0, Math.floor(inboxBadgeCount));
  const badgeText = safeBadge > 99 ? '99+' : String(safeBadge);

  return (
    <nav
      aria-label="Primary navigation"
      className="bottom-tab-bar fixed inset-x-0 bottom-0 z-50 w-full select-none"
    >
      <div className="mx-auto grid h-[var(--bottom-nav-height)] w-full max-w-2xl grid-cols-4 items-center px-2">
        {DESTINATIONS.map((dest) => {
          const Icon = dest.icon;
          const isActive = activeDestination === dest.id;
          const showBadge = dest.id === 'inbox' && safeBadge > 0;

          return (
            <a
              key={dest.id}
              href={dest.href}
              aria-current={isActive ? 'page' : undefined}
              aria-label={
                showBadge
                  ? `${dest.label}, ${safeBadge} unread`
                  : dest.label
              }
              onClick={(e) => {
                e.preventDefault();
                if (typeof window !== 'undefined' && window.location.hash !== dest.href) {
                  window.history.replaceState(null, '', dest.href);
                }
                onSelectDestination(dest.id);
              }}
              className={`group flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1 no-underline transition-colors duration-150 ${
                isActive
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <span
                className={`relative flex h-7 w-13 items-center justify-center rounded-full transition-colors duration-150 ${
                  isActive
                    ? 'bg-[var(--accent-soft)]'
                    : 'bg-transparent group-hover:bg-[var(--surface)]/70'
                }`}
              >
                <Icon
                  className="h-[21px] w-[21px]"
                  strokeWidth={isActive ? 2.25 : 1.75}
                  aria-hidden={true}
                />
                {showBadge && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-[var(--surface-card)]"
                  >
                    {badgeText}
                  </span>
                )}
              </span>
              <span
                className={`whitespace-nowrap text-[11px] leading-tight tracking-[-0.01em] ${
                  isActive ? 'font-semibold' : 'font-medium'
                }`}
              >
                {dest.label}
              </span>
            </a>
          );
        })}
      </div>
    </nav>
  );
};

import React from 'react';
import { Bookmark, Layers, LucideIcon, Settings, Sparkles, User } from 'lucide-react';
import { GlobalNavTab } from '../types/domain';

interface BottomNavProps {
  activeTab: GlobalNavTab;
  shelfBadgeCount: number;
  onSelect: (tab: GlobalNavTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  shelfBadgeCount,
  onSelect,
}) => {
  const items: Array<{
    id: GlobalNavTab;
    label: string;
    icon: LucideIcon;
    badge?: number;
    special?: boolean;
  }> = [
    { id: 'spaces', label: 'Spaces', icon: Layers },
    { id: 'shelf', label: 'Shelf', icon: Bookmark, badge: shelfBadgeCount },
    { id: 'milkyway', label: 'Milky Way', icon: Sparkles, special: true },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <nav className="global-bottom-nav" aria-label="Primary navigation">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`global-nav-item ${isActive ? 'active' : ''} ${item.special ? 'nav-item-special' : ''}`}
            onClick={() => onSelect(item.id)}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="global-nav-icon">
              <Icon size={20} strokeWidth={isActive ? 2.2 : 1.75} />
              {item.badge && item.badge > 0 ? (
                <span className="nav-badge" aria-label={`${item.badge} pending`}>
                  {item.badge > 9 ? '9+' : item.badge}
                </span>
              ) : null}
            </span>
            <span className="global-nav-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

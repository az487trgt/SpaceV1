import React from 'react';
import { MemberTone } from '../types/domain';

interface AvatarProps {
  initials: string;
  tone?: MemberTone;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  initials,
  tone = 'blue',
  avatarUrl,
  size = 'md',
  online,
  className = '',
}) => {
  return (
    <span className={`avatar avatar--${size} avatar--${tone} ${className}`}>
      {avatarUrl ? <img src={avatarUrl} alt={initials} /> : <span>{initials}</span>}
      {typeof online === 'boolean' && (
        <i className={`avatar-dot ${online ? 'is-online' : 'is-offline'}`} />
      )}
    </span>
  );
};

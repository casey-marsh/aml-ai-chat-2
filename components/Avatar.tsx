"use client";

type AvatarProps = {
  displayName?: string;
  email?: string;
  profileImageUrl?: string;
  size?: 'sm' | 'md' | 'lg';
};

export function Avatar({ displayName, email, profileImageUrl, size = 'md' }: AvatarProps) {
  const getInitials = () => {
    if (displayName) {
      const parts = displayName.trim().split(' ');
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      }
      return displayName.substring(0, 2).toUpperCase();
    }
    if (email) {
      return email.substring(0, 2).toUpperCase();
    }
    return 'U';
  };

  const sizeClasses = {
    sm: 'w-6 h-6 text-xs',
    md: 'w-8 h-8 text-sm',
    lg: 'w-12 h-12 text-base'
  };

  if (profileImageUrl) {
    return (
      <div className={`${sizeClasses[size]} rounded-full overflow-hidden flex-shrink-0`}>
        <img 
          src={profileImageUrl} 
          alt={displayName || email || 'User'} 
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div 
      className={`${sizeClasses[size]} rounded-full flex items-center justify-center font-medium flex-shrink-0`}
      style={{ 
        background: 'var(--primary)', 
        color: '#ffffff' 
      }}
    >
      {getInitials()}
    </div>
  );
}

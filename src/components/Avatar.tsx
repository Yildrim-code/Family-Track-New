import React from 'react';
import { getInitials, sanitizeHttpsUrl } from '../lib/helpers';

interface AvatarProps {
  name: string;
  photoURL?: string;
  size?: 'sm' | 'md' | 'lg';
  ringClass?: string;
}

const sizeMap = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
};

export const Avatar: React.FC<AvatarProps> = ({ name, photoURL, size = 'md', ringClass = '' }) => {
  const [imgFailed, setImgFailed] = React.useState(false);
  const safeSrc = sanitizeHttpsUrl(photoURL);

  React.useEffect(() => {
    setImgFailed(false);
  }, [safeSrc]);

  if (safeSrc && !imgFailed) {
    return (
      <img
        src={safeSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeMap[size]} shrink-0 rounded-full object-cover bg-slate-200 dark:bg-slate-700 ${ringClass}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeMap[size]} shrink-0 rounded-full bg-[#0F1F3D] dark:bg-blue-600 text-white font-semibold flex items-center justify-center select-none ${ringClass}`}
    >
      {getInitials(name)}
    </div>
  );
};

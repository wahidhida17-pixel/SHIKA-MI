import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';

export const DEFAULT_APP_LOGO_URL =
  '/assets/aistudio/file_00000000a76c821185bc1b4b3a898710_f6683b8c.png';

interface AppLogoProps {
  logoUrl?: string;
  alt?: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({
  logoUrl,
  alt = 'Logo SIMAH MI Syuriyah Pebatan',
  className = 'w-10 h-10 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0',
  fallbackClassName = 'w-10 h-10 rounded-lg bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0',
  iconClassName = 'w-5 h-5',
}) => {
  const cleanCustomUrl = (logoUrl || '').trim();
  const [customFailed, setCustomFailed] = useState(false);
  const [defaultFailed, setDefaultFailed] = useState(false);

  useEffect(() => {
    setCustomFailed(false);
    setDefaultFailed(false);
  }, [cleanCustomUrl]);

  const usingCustom = Boolean(cleanCustomUrl) && !customFailed;
  const activeSrc = usingCustom ? cleanCustomUrl : DEFAULT_APP_LOGO_URL;

  if (defaultFailed) {
    return (
      <div className={fallbackClassName} aria-label={alt}>
        <BookOpen className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (usingCustom) {
          setCustomFailed(true);
        } else {
          setDefaultFailed(true);
        }
      }}
      className={className}
    />
  );
};

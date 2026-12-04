import React, { useSyncExternalStore } from 'react';
import duricareLogoLight from '../assets/duricare-logo-light.png';
import duricareLogoDark from '../assets/duricare-logo-dark.png';

export interface BrandLogoProps {
  variant?: 'full' | 'icon';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  subtitle?: string;
  alt?: string;
  className?: string;
}

const SIZE_HEIGHT_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-5',
  sm: 'h-6',
  md: 'h-8',
  lg: 'h-10',
  xl: 'h-12',
};

function getTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function subscribeTheme(onChange: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {};
  }
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => observer.disconnect();
}

/**
 * Shared DuriCare brand logo using the human-approved light/dark assets.
 * - `variant="full"`: renders the complete 3:1 horizontal lockup.
 * - `variant="icon"`: frames only the left D-durian emblem from the exact 3:1
 *   asset inside the 41px transparent gap before the wordmark, without cropping
 *   the source PNG or squishing the horizontal wordmark into narrow slots.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'full',
  size = 'md',
  subtitle,
  alt = 'DuriCare',
  className = '',
}) => {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => 'light');
  const logoSrc = theme === 'dark' ? duricareLogoDark : duricareLogoLight;

  if (variant === 'icon') {
    return (
      <span
        className={`relative block w-8 h-11 overflow-hidden shrink-0 select-none ${className}`}
      >
        <img
          src={logoSrc}
          alt={alt}
          width={2172}
          height={724}
          decoding="async"
          draggable={false}
          className="h-11 w-[132px] max-w-none aspect-[3/1] object-contain object-left block -ml-[4.5px]"
        />
      </span>
    );
  }

  const heightClass = SIZE_HEIGHT_CLASSES[size];

  return (
    <div className={`inline-flex flex-col items-start min-w-0 shrink-0 select-none ${className}`}>
      <img
        src={logoSrc}
        alt={alt}
        width={2172}
        height={724}
        decoding="async"
        draggable={false}
        className={`${heightClass} w-auto max-w-full aspect-[3/1] object-contain shrink-0 block`}
      />
      {subtitle && (
        <span className="mt-0.5 text-[11px] leading-tight text-gray truncate max-w-full">
          {subtitle}
        </span>
      )}
    </div>
  );
};

export default BrandLogo;

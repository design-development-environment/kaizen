import React, { useId } from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * Kaizen v2 violet mark using the single-hue eased brand gradient token.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 28 }) => {
  const gradId = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`kz-brand-${gradId}`}
          x1="0"
          y1="0"
          x2="32"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--brand-400)" />
          <stop offset="100%" stopColor="var(--brand-800)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#kz-brand-${gradId})`} />
      <path
        d="M16 7.5L18.1 13.9L24.5 16L18.1 18.1L16 24.5L13.9 18.1L7.5 16L13.9 13.9L16 7.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
};

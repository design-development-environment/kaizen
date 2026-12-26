import React from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * Simple flat geometric mark for Kaizen / Hoshi (no gradients, Sequoia-clean).
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
  >
    <rect width="32" height="32" rx="8" fill="var(--color-accent)" />
    <path
      d="M16 7.5L18.1 13.9L24.5 16L18.1 18.1L16 24.5L13.9 18.1L7.5 16L13.9 13.9L16 7.5Z"
      fill="#FFFFFF"
    />
  </svg>
);

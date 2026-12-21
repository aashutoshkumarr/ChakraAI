import React, { useId } from 'react';

interface ChakraLogoProps {
  className?: string;
  size?: number;
}

export const ChakraLogo: React.FC<ChakraLogoProps> = ({ className = '', size = 34 }) => {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Chakra AI Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="50" y1="10" x2="50" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="50%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>

      {/* Left outer curved wave */}
      <path
        d="M 14 23 Q 37 50 14 77"
        stroke={`url(#${gradId})`}
        strokeWidth="10.5"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      {/* Left inner curved wave */}
      <path
        d="M 31 11 Q 50 50 31 89"
        stroke={`url(#${gradId})`}
        strokeWidth="10.5"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      {/* Right inner curved wave */}
      <path
        d="M 69 11 Q 50 50 69 89"
        stroke={`url(#${gradId})`}
        strokeWidth="10.5"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      {/* Right outer curved wave */}
      <path
        d="M 86 23 Q 63 50 86 77"
        stroke={`url(#${gradId})`}
        strokeWidth="10.5"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
    </svg>
  );
};

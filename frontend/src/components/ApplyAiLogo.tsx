'use client';

import React from 'react';

interface ApplyAiLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  withText?: boolean;
  textClassName?: string;
  className?: string;
}

export const ApplyAiLogo: React.FC<ApplyAiLogoProps> = ({
  size = 'md',
  withText = false,
  textClassName = '',
  className = '',
}) => {
  const sizeMap = {
    xs: { box: 'w-6 h-6 text-[13px]', text: 'text-sm' },
    sm: { box: 'w-7 h-7 text-[15px]', text: 'text-base' },
    md: { box: 'w-8 h-8 text-[17px]', text: 'text-lg' },
    lg: { box: 'w-10 h-10 text-xl', text: 'text-xl' },
    xl: { box: 'w-12 h-12 text-2xl', text: 'text-2xl' },
  };
  const currentSize = sizeMap[size];

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        aria-hidden
        className={`${currentSize.box} rounded-full bg-emerald-500 text-canvas font-heading italic flex items-center justify-center shrink-0 leading-none pb-px`}
      >
        a
      </span>
      {withText && (
        <span className={`font-heading font-medium tracking-[-0.02em] ${currentSize.text} ${textClassName || 'text-ink'}`}>
          Apply<em className="text-emerald-500">AI</em>
        </span>
      )}
    </div>
  );
};

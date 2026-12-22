import * as React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'pink'
  | 'blue'
  | 'green'
  | 'danger'
  | 'ghost';

export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-[#FFD23F] text-[#111111]',
  secondary: 'bg-white text-[#111111]',
  pink: 'bg-[#FF90E8] text-[#111111]',
  blue: 'bg-[#7CC4FF] text-[#111111]',
  green: 'bg-[#8BE28B] text-[#111111]',
  danger: 'bg-[#FF6B6B] text-[#111111]',
  ghost: 'bg-[#FFF6E5] text-[#111111]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3 py-1.5 text-sm',
  md: 'min-h-[44px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] px-5 py-2.5 text-base',
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pill?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      pill = false,
      type = 'button',
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'nb-btn inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap cursor-pointer',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        pill && 'rounded-full',
        className
      )}
      {...props}
    />
  )
);

Button.displayName = 'Button';

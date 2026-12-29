import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'soft' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'iconSm';

const BASE =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-field font-medium transition-[background-color,border-color,color,box-shadow,opacity] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-55 [&_svg]:shrink-0';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(16,23,42,0.14)] hover:bg-primary-hover active:bg-primary-hover',
  secondary: 'border border-border bg-surface text-foreground shadow-card hover:bg-surface-hover',
  outline: 'border border-border-strong bg-transparent text-foreground hover:bg-surface-hover',
  ghost: 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
  destructive:
    'bg-error text-white hover:bg-error/90 dark:border dark:border-error/40 dark:bg-error/15 dark:text-error-foreground dark:hover:bg-error/25',
  soft: 'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft/75',
  link: 'h-auto px-0 text-primary underline-offset-4 hover:underline',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] [&_svg]:size-3.5',
  md: 'h-10 px-4 text-sm [&_svg]:size-4',
  lg: 'h-11 px-5 text-[15px] [&_svg]:size-[18px]',
  icon: 'h-10 w-10 [&_svg]:size-4',
  iconSm: 'h-8 w-8 [&_svg]:size-4',
};

export function buttonVariants(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  const { variant = 'primary', size = 'md', className } = options;
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and disables the button while an action is in flight. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading = false, disabled, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonVariants({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
});

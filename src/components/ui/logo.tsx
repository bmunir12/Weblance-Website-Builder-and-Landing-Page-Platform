import Link from 'next/link';
import { cn } from '@/lib/utils';

/** The Weblance mark: a navy tile with a violet gradient pulse and a cyan dot. */
export function LogoMark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Weblance"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id="wb-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7657F6" />
          <stop offset="1" stopColor="#5145CD" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#10172A" />
      <rect x="8" y="8" width="48" height="48" rx="12" fill="url(#wb-logo-gradient)" />
      <path
        d="M16 22l7 22 9-15 9 15 7-22"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="49" cy="16" r="4" fill="#22D3EE" />
    </svg>
  );
}

export function Logo({
  className,
  href = '/',
  showTagline = false,
  markSize = 32,
}: {
  className?: string;
  href?: string;
  showTagline?: boolean;
  markSize?: number;
}) {
  return (
    <Link
      href={href}
      className={cn('inline-flex items-center gap-2.5 rounded-field outline-none', className)}
      aria-label="Weblance home"
    >
      <LogoMark size={markSize} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[19px] font-extrabold tracking-tight text-foreground">Weblance</span>
        {showTagline ? (
          <span className="mt-1 text-[11px] font-medium text-muted-foreground">Create. Design. Publish.</span>
        ) : null}
      </span>
    </Link>
  );
}

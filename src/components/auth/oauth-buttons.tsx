'use client';

import { KeyRound } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface OAuthProviderOption {
  key: string;
  name: string;
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'google') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z" />
        <path fill="#FBBC05" d="M5.27 14.29a7.19 7.19 0 0 1 0-4.58V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09Z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
      </svg>
    );
  }
  if (provider === 'microsoft') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
        <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
        <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
        <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
      </svg>
    );
  }
  return <KeyRound aria-hidden="true" />;
}

/** Provider sign-in buttons. Hidden entirely when no provider is configured. */
export function OAuthButtons({
  providers,
  next,
  mode = 'signin',
  className,
}: {
  providers: OAuthProviderOption[];
  next?: string;
  mode?: 'signin' | 'signup';
  className?: string;
}) {
  if (providers.length === 0) return null;
  return (
    <div className={cn('space-y-4', className)}>
      <div className={cn('grid gap-2.5', providers.length > 1 && 'sm:grid-cols-2')}>
        {providers.map((provider) => {
          const query = new URLSearchParams();
          if (next) query.set('next', next);
          const suffix = query.size > 0 ? `?${query.toString()}` : '';
          return (
            <a
              key={provider.key}
              href={`/api/auth/oauth/${provider.key}${suffix}`}
              className={cn(buttonVariants({ variant: 'secondary', size: 'md' }), 'w-full')}
              data-testid={`oauth-${provider.key}`}
            >
              <ProviderIcon provider={provider.key} />
              {mode === 'signup' ? 'Sign up' : 'Continue'} with {provider.name}
            </a>
          );
        })}
      </div>
      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs font-medium uppercase tracking-wide text-subtle-foreground">or continue with email</span>
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

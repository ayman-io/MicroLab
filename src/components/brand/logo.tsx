import { cn } from '@/lib/utils';

interface MicroLabLogoProps {
  variant?: 'icon' | 'compact' | 'full';
  className?: string;
}

export function MicroLabMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('size-8 shrink-0', className)}
      aria-hidden="true"
    >
      {/* Chip body */}
      <rect
        x="7"
        y="7"
        width="22"
        height="22"
        rx="5"
        className="fill-primary/15 stroke-primary"
        strokeWidth="1.75"
      />
      {/* Top pins */}
      <path
        d="M12.5 3.5V7M18 3.5V7M23.5 3.5V7"
        className="stroke-primary"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Bottom pins */}
      <path
        d="M12.5 29V32.5M18 29V32.5M23.5 29V32.5"
        className="stroke-primary"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Left pins */}
      <path
        d="M3.5 12.5H7M3.5 18H7M3.5 23.5H7"
        className="stroke-primary"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Right pins */}
      <path
        d="M29 12.5H32.5M29 18H32.5M29 23.5H32.5"
        className="stroke-primary"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Abstract M circuit trace */}
      <path
        d="M12 23.5V13.5L18 19.5L24 13.5V23.5"
        className="stroke-primary"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Center node pad */}
      <circle cx="18" cy="19.5" r="1.5" className="fill-foreground" />
    </svg>
  );
}

export function MicroLabLogo({ variant = 'full', className }: MicroLabLogoProps) {
  if (variant === 'icon') {
    return (
      <span className={cn('inline-flex items-center', className)} aria-label="MicroLab 8086">
        <MicroLabMark />
      </span>
    );
  }

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <MicroLabMark className={variant === 'compact' ? 'size-7' : 'size-8'} />
      <span className="flex flex-col leading-none">
        <span className="inline-flex items-baseline gap-1.5 font-heading font-semibold tracking-tight text-foreground">
          <span className={variant === 'compact' ? 'text-sm' : 'text-base'}>MicroLab</span>
          <span className="font-mono text-xs font-semibold text-primary">8086</span>
        </span>
        {variant === 'full' && (
          <span className="mt-0.5 text-[11px] font-medium text-muted-foreground">
            Architecture &amp; Circuit Lab
          </span>
        )}
      </span>
    </span>
  );
}

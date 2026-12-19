import { MicroLabLogo } from '@/components/brand/logo';
import type { AppRoute } from '@/app/routes';

interface SiteFooterProps {
  onNavigate: (route: AppRoute, anchorId?: string) => void;
}

export function SiteFooter({ onNavigate }: SiteFooterProps) {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="flex max-w-sm flex-col gap-3">
            <MicroLabLogo variant="compact" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Understand Every Instruction. Visualize Every Connection.
            </p>
            <p className="text-xs text-muted-foreground">
              Frontend-only university graduation project
              <span className="mx-2" aria-hidden="true">
                ·
              </span>
              No backend required
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-sm sm:gap-14">
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-foreground">
                Product
              </span>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="w-fit text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="w-fit text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                Simulation Workspace
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reference')}
                className="w-fit text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                Instruction Reference
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-foreground">
                Workspace
              </span>
              <button
                type="button"
                onClick={() => onNavigate('landing', 'features')}
                className="w-fit text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="w-fit text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                Settings &amp; Resources
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>MicroLab 8086</span>
          <span>Browser-only · IndexedDB persistence · Offline educational guide</span>
        </div>
      </div>
    </footer>
  );
}

import { useState } from 'react';
import { Menu } from 'lucide-react';
import { MicroLabLogo } from '@/components/brand/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { AppRoute } from '@/app/routes';
import { cn } from '@/lib/utils';

interface SiteHeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, anchorId?: string) => void;
}

const NAV_ITEMS: {
  label: string;
  route: AppRoute;
  anchorId?: string;
}[] = [
  { label: 'Home', route: 'landing' },
  { label: 'Dashboard', route: 'dashboard' },
  { label: 'Workspace', route: 'workspace' },
  { label: 'Reference', route: 'reference' },
  { label: 'Settings', route: 'settings' },
];

export function SiteHeader({ currentRoute, onNavigate }: SiteHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (route: AppRoute, anchorId?: string) => {
    setMobileOpen(false);
    onNavigate(route, anchorId);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => handleNavClick('landing')}
          className="shrink-0 whitespace-nowrap rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 cursor-pointer"
          aria-label="MicroLab 8086 home"
        >
          <MicroLabLogo variant="compact" />
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = !item.anchorId && currentRoute === item.route;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNavClick(item.route, item.anchorId)}
                className={cn(
                  'shrink-0 whitespace-nowrap text-sm transition-colors outline-none hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer',
                  isActive
                    ? 'font-medium text-foreground underline underline-offset-4 decoration-primary'
                    : 'text-muted-foreground'
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <ThemeToggle />
          <Button
            size="sm"
            onClick={() => handleNavClick('dashboard')}
            className="hidden whitespace-nowrap shrink-0 sm:inline-flex"
          >
            Start Building
          </Button>

          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="md:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="size-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Navigation</DialogTitle>
              </DialogHeader>
              <nav
                aria-label="Mobile navigation"
                className="flex flex-col gap-1 py-1"
              >
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleNavClick(item.route, item.anchorId)}
                    className="flex min-h-11 items-center rounded-md px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
              <Button
                onClick={() => handleNavClick('dashboard')}
                className="w-full"
              >
                Start Building
              </Button>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  parseHashRoute,
  routeToHash,
  type AppRoute,
} from '@/app/routes';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { DashboardPage } from '@/features/dashboard/dashboard-page';
import { InstructionReferencePage } from '@/features/instruction-reference/reference-page';
import { LandingPage } from '@/features/landing/landing-page';
import { SettingsPage } from '@/features/settings/settings-page';
import { WorkspacePage } from '@/features/workspace/workspace-page';
import { ErrorBoundary } from '@/shared/components/error-boundary';

export function App() {
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(parseHashRoute);

  useEffect(() => {
    const onHashChange = () => {
      setCurrentRoute(parseHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route: AppRoute, anchorId?: string) => {
    const targetHash = routeToHash(route);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setCurrentRoute(route);

    if (anchorId) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(anchorId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  // Full-viewport IDE layout for simulation workspace
  if (currentRoute === 'workspace') {
    return (
      <ErrorBoundary>
        <WorkspacePage onNavigate={navigate} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <SiteHeader currentRoute={currentRoute} onNavigate={navigate} />

        <main className="flex-1">
          {currentRoute === 'landing' && (
            <LandingPage
              onNavigate={(route) =>
                navigate(route === 'workspace' ? 'dashboard' : route)
              }
            />
          )}
          {currentRoute === 'dashboard' && (
            <DashboardPage onNavigate={navigate} />
          )}
          {currentRoute === 'reference' && <InstructionReferencePage />}
          {currentRoute === 'settings' && <SettingsPage />}
        </main>

        <SiteFooter onNavigate={navigate} />
      </div>
    </ErrorBoundary>
  );
}

export default App;

export type AppRoute =
  | 'landing'
  | 'dashboard'
  | 'workspace'
  | 'reference'
  | 'settings';

export function parseHashRoute(): AppRoute {
  if (typeof window === 'undefined') return 'landing';
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  switch (hash) {
    case 'dashboard':
    case 'workspace':
    case 'reference':
    case 'settings':
      return hash;
    case 'design-system':
    case 'prompts':
      return 'settings';
    default:
      return 'landing';
  }
}

export function routeToHash(route: AppRoute): string {
  return route === 'landing' ? '#/' : `#/${route}`;
}

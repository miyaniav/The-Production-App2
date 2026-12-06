export type AppRouteKey =
  | 'home'
  | 'login'
  | 'loginadmin'
  | 'onboarding'
  | 'dashboard'
  | 'techs'
  | 'client-portal'
  | 'client-approval'
  | 'admin'
  | 'admin-applications'
  | 'admin-proposals'
  | 'admin-inventory'
  | 'admin-invoices'
  | 'admin-roster'
  | 'docs'
  | 'docs-user-guide'
  | 'docs-api';

export const APP_ROUTES: Record<AppRouteKey, string> = {
  home: '/',
  login: '/log in',
  loginadmin: '/loginadmin',
  onboarding: '/onboarding',
  dashboard: '/dashboard',
  techs: '/techs',
  'client-portal': '/portal',
  'client-approval': '/client-approval',
  admin: '/admin',
  'admin-applications': '/admin/applications',
  'admin-proposals': '/admin/proposals',
  'admin-inventory': '/admin/inventory',
  'admin-invoices': '/admin/invoices',
  'admin-roster': '/admin/roster',
  docs: '/docs',
  'docs-user-guide': '/docs/user-guide',
  'docs-api': '/docs/api',
};

export function normalizePathname(rawPathname: string): string {
  let decoded = rawPathname || '/';
  try {
    decoded = decodeURIComponent(rawPathname || '/');
  } catch {
    decoded = rawPathname || '/';
  }
  const trimmed = decoded.trim();
  if (trimmed === '' || trimmed === '/') return '/';
  return trimmed.replace(/\/+$/, '').toLowerCase();
}

export function parseAppRoute(pathname: string): AppRouteKey {
  const normalized = normalizePathname(pathname);

  if (
    normalized === '/client-approval' ||
    normalized.startsWith('/client-approval/') ||
    normalized === '/approve' ||
    normalized.startsWith('/approve/')
  ) {
    return 'client-approval';
  }

  if (
    normalized === '/portal' ||
    normalized === '/client-portal' ||
    normalized === '/client' ||
    normalized.startsWith('/portal/')
  ) {
    return 'client-portal';
  }

  switch (normalized) {
    case '/':
    case '/pricing':
      return 'home';
    case '/log in':
    case '/login':
      return 'login';
    case '/loginadmin':
      return 'loginadmin';
    case '/onboarding':
    case '/signup':
      return 'onboarding';
    case '/settings':
    case '/dashboard':
      return 'dashboard';
    case '/techs':
      return 'techs';
    case '/admin':
      return 'admin';
    case '/admin/applications':
      return 'admin-applications';
    case '/admin/proposals':
    case '/admin/quotes':
    case '/admin/proposals-and-quotes':
    case '/admin/proposals and quotes':
      return 'admin-proposals';
    case '/admin/inventory':
      return 'admin-inventory';
    case '/admin/invoices':
      return 'admin-invoices';
    case '/admin/roster':
      return 'admin-roster';
    case '/docs':
    case '/docs/user-guide':
    case '/help':
      return 'docs-user-guide';
    case '/docs/api':
    case '/api-docs':
      return 'docs-api';
    default:
      return 'home';
  }
}

export function extractPortalCodeFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const queryCode = searchParams.get('code') || searchParams.get('projectCode') || '';
  if (queryCode.trim()) {
    return queryCode.trim().toUpperCase();
  }
  const normalized = normalizePathname(window.location.pathname);
  if (normalized.startsWith('/portal/')) {
    const segment = normalized.slice('/portal/'.length).split('/')[0] || '';
    return segment.trim().toUpperCase();
  }
  return '';
}

export function extractInviteParamsFromLocation(): {
  orgId: string;
  inviteId: string;
  checkout: string;
  sessionId: string;
  tab: string;
  plan: string;
} {
  if (typeof window === 'undefined') {
    return { orgId: '', inviteId: '', checkout: '', sessionId: '', tab: '', plan: '' };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    orgId: (params.get('org') || '').trim(),
    inviteId: (params.get('invite') || '').trim(),
    checkout: (params.get('checkout') || '').trim(),
    sessionId: (params.get('session_id') || '').trim(),
    tab: (params.get('tab') || '').trim(),
    plan: (params.get('plan') || '').trim(),
  };
}

export function getRouteEventName(): string {
  return 'itw-route-change';
}

export function navigateToPath(path: string, replace = false): void {
  const target = path.startsWith('/') ? path : `/${path}`;
  const currentFull = `${window.location.pathname}${window.location.search}`;
  if (replace) {
    window.history.replaceState({}, '', target);
  } else if (currentFull !== target) {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new CustomEvent(getRouteEventName(), { detail: { path: target } }));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

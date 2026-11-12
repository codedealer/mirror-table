import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let navigateTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetModules();
  navigateTo = vi.fn((path: string) => path);
  vi.stubGlobal('defineNuxtRouteMiddleware', (middleware: unknown) => middleware);
  vi.stubGlobal('navigateTo', navigateTo);
  vi.stubGlobal('useUserStore', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('global auth route middleware', () => {
  async function guard() {
    return (await import('./auth.global')).handleAuthRoute;
  }

  function store(overrides: Record<string, unknown> = {}) {
    return {
      isAuthResolved: true,
      user: null,
      waitForAuthResolved: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    } as Parameters<Awaited<ReturnType<typeof guard>>>[1];
  }

  it('keeps a requested Table Session while initial auth is pending, then preserves it for a Firebase user', async () => {
    const handleAuthRoute = await guard();
    let resolveAuth!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveAuth = resolve;
    });
    const authStore = store({
      isAuthResolved: false,
      user: null,
      waitForAuthResolved: vi.fn(() => pending),
    });

    let finished = false;
    const result = handleAuthRoute({ path: '/g/table-123' }, authStore, true).then(() => {
      finished = true;
    });
    await Promise.resolve();

    expect(finished).toBe(false);
    expect(navigateTo).not.toHaveBeenCalled();

    // Firebase has identified the user; token/profile loading may still be ongoing.
    Object.assign(authStore, { isAuthResolved: true, user: { uid: 'user-1' } });
    resolveAuth();
    await result;

    expect(navigateTo).not.toHaveBeenCalled();
    expect(authStore.waitForAuthResolved).toHaveBeenCalledOnce();
  });

  it('redirects a protected route only after Firebase confirms signed out', async () => {
    const handleAuthRoute = await guard();
    let resolveAuth!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveAuth = resolve;
    });
    const authStore = store({ isAuthResolved: false, waitForAuthResolved: () => pending });
    const routeResult = handleAuthRoute({ path: '/g/table-123' }, authStore, true);

    expect(navigateTo).not.toHaveBeenCalled();
    Object.assign(authStore, { isAuthResolved: true, user: null });
    resolveAuth();

    await expect(routeResult).resolves.toBe('/');
    expect(navigateTo).toHaveBeenCalledWith('/');
  });

  it('redirects a resolved Firebase user from sign-in to Dashboard and permits signed-out sign-in', async () => {
    const handleAuthRoute = await guard();

    await expect(handleAuthRoute(
      { path: '/' },
      store({ user: { uid: 'user-1' } }),
      true,
    )).resolves.toBe('/dashboard');
    expect(navigateTo).toHaveBeenCalledWith('/dashboard');

    navigateTo.mockClear();
    await expect(handleAuthRoute({ path: '/' }, store(), true)).resolves.toBeUndefined();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('does not use a missing token cookie to reject a current Firebase user', async () => {
    const handleAuthRoute = await guard();
    const authStore = store({ user: { uid: 'user-1' }, isLoggedIn: false });

    await expect(handleAuthRoute({ path: '/g/table-123' }, authStore, true)).resolves.toBeUndefined();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('redirects on a later sign-out while keeping public route policy unchanged', async () => {
    const handleAuthRoute = await guard();

    await expect(handleAuthRoute({ path: '/g/table-123' }, store({ user: null }), true)).resolves.toBe('/');
    expect(navigateTo).toHaveBeenCalledWith('/');

    navigateTo.mockClear();
    await expect(handleAuthRoute({ path: '/d' }, store(), true)).resolves.toBeUndefined();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('leaves SSR routes undecided without waiting for client-only Firebase auth', async () => {
    const handleAuthRoute = await guard();
    const authStore = store({
      isAuthResolved: false,
      waitForAuthResolved: vi.fn(),
    });

    await expect(handleAuthRoute({ path: '/g/table-123' }, authStore, false)).resolves.toBeUndefined();
    expect(authStore.waitForAuthResolved).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
  });
});

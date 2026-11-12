import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive } from 'vue';
import { useAuthRouteBoundary } from './useAuthRouteBoundary';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('auth route boundary', () => {
  it('hides a protected route and redirects when auth signs out without navigation', async () => {
    const navigateTo = vi.fn();
    vi.stubGlobal('navigateTo', navigateTo);

    const userStore = reactive({
      isAuthResolved: true,
      user: { uid: 'user-1' } as { uid: string } | null,
    });
    const route = reactive({ path: '/g/table-123' });
    const scope = effectScope();
    const boundary = scope.run(() => useAuthRouteBoundary(userStore, route))!;

    expect(boundary.isAuthPending.value).toBe(false);
    expect(navigateTo).not.toHaveBeenCalled();

    // Firebase reports sign-out while this same protected route remains active.
    userStore.user = null;

    // The app-level AuthPending gate hides the existing protected page immediately.
    expect(route.path).toBe('/g/table-123');
    expect(boundary.isAuthPending.value).toBe(true);
    expect(navigateTo).not.toHaveBeenCalled();

    await nextTick();

    expect(navigateTo).toHaveBeenCalledWith('/', { replace: true });
    expect(route.path).toBe('/g/table-123');
    expect(boundary.isAuthPending.value).toBe(true);
    scope.stop();
  });

  it('does not redirect a signed-out user from a public route', async () => {
    const navigateTo = vi.fn();
    vi.stubGlobal('navigateTo', navigateTo);

    const userStore = reactive({ isAuthResolved: true, user: null });
    const route = reactive({ path: '/d' });
    const scope = effectScope();
    const boundary = scope.run(() => useAuthRouteBoundary(userStore, route))!;

    await nextTick();

    expect(boundary.isAuthPending.value).toBe(false);
    expect(navigateTo).not.toHaveBeenCalled();
    scope.stop();
  });
});

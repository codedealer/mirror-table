
export default defineNuxtRouteMiddleware(async (to, from) => {
  // Crossing the lab boundary requires a fresh app with or without Firebase.
  if (import.meta.dev && from.matched.length && (from.path === '/dev') !== (to.path === '/dev')) {
    reloadNuxtApp({ path: to.fullPath, force: true });
    return abortNavigation();
  }

  if (to.path === '/dev') {
    if (!import.meta.dev) {
      return abortNavigation(createError({
        statusCode: 404,
        statusMessage: 'Not Found',
      }));
    }

    return;
  }

  const userStore = useUserStore();
  return handleAuthRoute(to, userStore, import.meta.client);
});

/**
 * Apply auth-dependent route decisions after Firebase has reported its initial
 * state. SSR intentionally leaves the route undecided because Firebase Auth is
 * initialized only in the browser.
 */
export async function handleAuthRoute(
  to: { path: string },
  userStore: Pick<ReturnType<typeof useUserStore>, 'isAuthResolved' | 'user' | 'waitForAuthResolved'>,
  isClient: boolean,
) {
  if (!isClient) {
    return;
  }

  if (!userStore.isAuthResolved) {
    await userStore.waitForAuthResolved();
  }

  const isPublicRoute = ['/', '/d'].includes(to.path);
  if (!userStore.user && !isPublicRoute) {
    return navigateTo('/');
  }

  if (userStore.user && to.path === '/') {
    return navigateTo('/dashboard');
  }
}

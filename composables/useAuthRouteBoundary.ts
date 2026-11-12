import { computed, watch } from 'vue';

const PUBLIC_ROUTES = new Set(['/', '/d']);

interface AuthRouteState {
  isAuthResolved: boolean;
  user: unknown;
}

interface RouteState {
  path: string;
}

/**
 * Keep protected page content hidden whenever the current Firebase identity is
 * unavailable, and redirect a later sign-out without waiting for navigation.
 */
export function useAuthRouteBoundary(userStore: AuthRouteState, route: RouteState) {
  const isProtectedRoute = () => !PUBLIC_ROUTES.has(route.path);

  const isAuthPending = computed(() =>
    !userStore.isAuthResolved || (!userStore.user && isProtectedRoute()),
  );

  watch(
    () => userStore.user,
    (user) => {
      if (!user && userStore.isAuthResolved && isProtectedRoute()) {
        void navigateTo('/', { replace: true });
      }
    },
  );

  return { isAuthPending };
}

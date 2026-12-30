// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import App from './app.vue';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  { path: '/dev', dev: true, isolated: true },
  { path: '/dashboard', dev: true, isolated: false },
  { path: '/dev', dev: false, isolated: false },
])('isolates only the development lab from Firebase and OAuth ($path, dev=$dev)', async ({ path, dev, isolated }) => {
  vi.stubEnv('DEV', dev);
  vi.stubGlobal('useRoute', () => ({ path, query: { prototype: 'markdown-editor' } }));
  vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin);
  vi.stubGlobal('useRuntimeConfig', vi.fn(() => {
    throw new Error('Firebase setup');
  }));
  vi.stubGlobal('useUserStore', vi.fn());
  vi.stubGlobal('useAuthRouteBoundary', () => ({ isAuthPending: true }));

  const { default: firebase } = await import('./plugins/firebase.client');
  const setup = () => firebase({} as ReturnType<typeof useNuxtApp>);
  if (isolated)
    expect(setup).not.toThrow();
  else
    expect(setup).toThrow('Firebase setup');

  const wrapper = mount(App, {
    global: { stubs: { AuthPending: true, NuxtLayout: { template: '<slot />' }, NuxtPage: true } },
  });
  await nextTick();
  expect(wrapper.find('nuxt-page-stub').exists()).toBe(isolated);
  expect(useUserStore).toHaveBeenCalledTimes(isolated ? 0 : 1);
  wrapper.unmount();
});

// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, disposePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { onMounted, ref, toRefs } from 'vue';
import { useNotificationStore } from '~/stores/notification-store';
import TheNotifications from './TheNotifications.vue';

const viewport = () => {
  vi.useFakeTimers();
  vi.stubGlobal('ref', ref);
  vi.stubGlobal('toRefs', toRefs);
  vi.stubGlobal('onMounted', onMounted);
  vi.stubGlobal('useNotificationStore', useNotificationStore);
  const pinia = createPinia();
  const notifications = useNotificationStore(pinia);
  const wrapper = mount(TheNotifications, {
    global: {
      plugins: [pinia],
      stubs: { VaIcon: true, VaButton: { template: '<button />' } },
    },
  });
  return { pinia, wrapper, notifications };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows cleanup IDs and the final total once, after earlier notifications clear', async () => {
  const { pinia, wrapper, notifications } = viewport();
  const initialErrors = Array.from({ length: 12 }, (_, i) => `Failed to import image ${i + 1}`);
  const sceneWarning = 'Could not clean up imported scene (scene-123), which may still exist';
  const assetWarning = 'Could not clean up imported asset (asset-456), which may still exist';
  const total = 'Imported 1 scene(s), 12 failed';
  const visibleMessages = () => wrapper.findAll('.toast-notification__message').map(toast => toast.text());

  try {
    initialErrors.forEach(notifications.error);
    notifications.error(sceneWarning);
    notifications.error(assetWarning);
    notifications.success(total);
    await wrapper.vm.$nextTick();

    for (const message of initialErrors) {
      expect(visibleMessages()).toEqual([message]);
      await vi.advanceTimersByTimeAsync(5000);
      await wrapper.vm.$nextTick();
    }

    // More than a minute elapsed while the cleanup alerts and total waited.
    expect(visibleMessages()).toEqual([sceneWarning]);
    await vi.advanceTimersByTimeAsync(4500);
    expect(visibleMessages()).toEqual([sceneWarning]);
    await wrapper.get('button[aria-label="Dismiss notification"]').trigger('click');
    expect(visibleMessages()).toEqual([assetWarning]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(visibleMessages()).toEqual([total]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(visibleMessages()).toEqual([]);
    expect(notifications.notifications).toEqual([]);
  } finally {
    wrapper.unmount();
    disposePinia(pinia);
  }
});

it('does not expire a notification while its dismiss button has keyboard focus', async () => {
  const { pinia, wrapper, notifications } = viewport();
  try {
    notifications.error('Cleanup failed');
    await wrapper.vm.$nextTick();
    const dismiss = wrapper.get('button[aria-label="Dismiss notification"]');
    await dismiss.trigger('focusin');
    await vi.advanceTimersByTimeAsync(6000);
    expect(wrapper.text()).toContain('Cleanup failed');
    await dismiss.trigger('focusout');
    await vi.advanceTimersByTimeAsync(5000);
    expect(wrapper.text()).not.toContain('Cleanup failed');
  } finally {
    wrapper.unmount();
    disposePinia(pinia);
  }
});

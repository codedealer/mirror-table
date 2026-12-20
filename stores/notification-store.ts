import type { Notification } from '~/models/types';
import { acceptHMRUpdate, defineStore } from 'pinia';

export const useNotificationStore = defineStore('notification', () => {
  const notifications = ref<Notification[]>([]);
  let nextId = 0;

  const add = (notification: Partial<Notification>) => {
    const id = `${Date.now()}-${nextId++}`;
    notifications.value.push({
      id,
      message: notification.message ?? '',
      ...notification,
    });
  };

  const error = (message: string) => {
    add({ message, icon: 'error_outline', color: 'var(--va-danger-dark)' });
  };

  const success = (message: string) => {
    add({ message, icon: 'check_circle_outline' });
  };

  const remove = (id: string) => {
    notifications.value = notifications.value.filter(n => n.id !== id);
  };

  return {
    notifications,
    add,
    error,
    success,
    remove,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(
    acceptHMRUpdate(useNotificationStore, import.meta.hot),
  );
}

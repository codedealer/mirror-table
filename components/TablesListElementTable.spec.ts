// @vitest-environment jsdom
import type { TableCard } from '~/models/types';
import { mount } from '@vue/test-utils';
import { Timestamp } from 'firebase/firestore';
import { afterEach, expect, it, vi } from 'vitest';
import { computed, ref, useId } from 'vue';
import Card from './TablesListElementTable.vue';

const recordLaunch = vi.fn().mockResolvedValue(undefined);
const remove = vi.fn().mockResolvedValue(undefined);
const notifications = { success: vi.fn(), error: vi.fn() };
const table = {
  id: 'one',
  slug: 'first',
  title: 'First',
  role: 'owner',
  createdAt: Timestamp.fromMillis(1000),
  lastAccess: Timestamp.fromMillis(1000),
} as TableCard;

function mountCard() {
  vi.stubGlobal('computed', computed);
  vi.stubGlobal('ref', ref);
  vi.stubGlobal('useId', useId);
  vi.stubGlobal('useNotificationStore', () => notifications);
  vi.stubGlobal('useFirestoreTable', () => ({ recordLaunch, remove }));
  return mount(Card, {
    props: { table },
    global: {
      stubs: {
        NuxtLink: { template: '<a><slot /></a>' },
        VaCard: { template: '<article><slot /></article>' },
        VaIcon: true,
        VaButton: { template: '<button><slot /></button>' },
        DriveThumbnail: true,
      },
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('distinguishes the initial creation timestamp from a launch and records link clicks only', async () => {
  const card = mountCard();
  expect(card.text()).toContain('Created:');
  expect(recordLaunch).not.toHaveBeenCalled();
  await card.get('a').trigger('click');
  expect(recordLaunch).toHaveBeenCalledExactlyOnceWith(table.id);
  await card.setProps({ table: { ...table, lastAccess: Timestamp.fromMillis(2000) } });
  expect(card.text()).toContain('Last launch:');
  await card.get('a').trigger('auxclick', { button: 1 });
  expect(recordLaunch).toHaveBeenCalledTimes(2);
});

it('keeps deletion separate from launch and requires confirmation', async () => {
  const card = mountCard();
  const dialog = card.get('dialog').element as HTMLDialogElement;
  dialog.showModal = vi.fn();
  dialog.close = vi.fn();
  await card.get('.delete').trigger('click');
  expect(dialog.showModal).toHaveBeenCalledOnce();
  await card.get('dialog button').trigger('click');
  expect(remove).not.toHaveBeenCalled();
  await card.get('.delete').trigger('click');
  await card.get('dialog button:last-child').trigger('click');
  expect(remove).toHaveBeenCalledExactlyOnceWith(table.id);
  expect(recordLaunch).not.toHaveBeenCalled();
});

it('offers retry instead of launch during cleanup and no delete action for viewers', async () => {
  const card = mountCard();
  await card.setProps({ table: { ...table, deleted: true } });
  expect(card.find('a').exists()).toBe(false);
  expect(card.get('.delete').attributes('title')).toBe('Retry deletion');
  await card.setProps({ table: { ...table, role: 'viewer' } });
  expect(card.find('.delete').exists()).toBe(false);
  expect(card.find('a').exists()).toBe(true);
});

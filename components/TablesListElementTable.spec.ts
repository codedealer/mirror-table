// @vitest-environment jsdom
import type { TableCard } from '~/models/types';
import { mount } from '@vue/test-utils';
import { Timestamp } from 'firebase/firestore';
import { afterEach, expect, it, vi } from 'vitest';
import { computed } from 'vue';
import Card from './TablesListElementTable.vue';

const recordLaunch = vi.fn().mockResolvedValue(undefined);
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
  vi.stubGlobal('useFirestoreTable', () => ({ recordLaunch }));
  return mount(Card, {
    props: { table },
    global: {
      stubs: {
        NuxtLink: { template: '<a><slot /></a>' },
        VaCard: { template: '<article><slot /></article>' },
        VaIcon: true,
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

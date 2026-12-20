// @vitest-environment jsdom
import type { DriveAsset, DriveFile, DriveWidget } from '~/models/types';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia, storeToRefs } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import { createVuestic, VaModal } from 'vuestic-ui';
import { isDriveAsset, isDriveWidget } from '~/models/types';
import { useDriveSearchStore } from '~/stores/drive-tree-search-store';
import ContextPanel from './ContextPanel.vue';
import DriveDirectorySearch from './DriveDirectorySearch.vue';
import ItemSelector from './ItemSelector.vue';

const mocks = vi.hoisted(() => ({
  actions: new Map<string, Array<{ id: string; label: string; action: () => void; disabled: boolean; pinned: boolean; alwaysVisible: boolean }>>(),
  search: vi.fn(),
  opened: vi.fn(),
}));

const file = { loading: false, loadedAt: 0, originalFilename: '', ownedByMe: true, shared: false, trashed: false };
const first: DriveAsset = { ...file, id: 'one', name: 'First.asset', appProperties: { type: 'asset', kind: 'complex', title: '', showTitle: false } };
const second = { ...first, id: 'two', name: 'Second.asset' };
const group: DriveWidget = { ...file, id: 'group', name: 'Group.widget', appProperties: { type: 'widget', template: 'nimble-group' } };
const linkedWidget = { ...group, id: 'linked', name: 'Linked.widget' };
let store: ReturnType<typeof useDriveSearchStore>;
const Modal = defineComponent({
  emits: ['update:modelValue', 'cancel'],
  setup(_, { slots }) { return () => h('div', slots.default?.()); },
});

const passthrough = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) { return () => h('div', attrs, slots.default?.()); },
});
const Button = defineComponent({
  props: ['disabled', 'icon', 'title', 'ariaLabel'],
  emits: ['click'],
  setup(props, { attrs, emit, slots }) {
    return () => h('button', { ...attrs, 'disabled': props.disabled, 'title': props.title, 'aria-label': attrs['aria-label'], 'onClick': (event: Event) => emit('click', event) }, slots.default?.());
  },
});
const Dropdown = defineComponent({
  setup(_, { slots }) {
    const open = ref(false);
    return () => h('div', { class: 'dropdown-stub' }, [
      h('button', { 'aria-label': 'More actions', 'onClick': () => { open.value = !open.value; } }, 'More'),
      ...(open.value ? [h('div', { class: 'dropdown-stub__menu' }, slots.default?.())] : []),
    ]);
  },
});
const ListItem = defineComponent({
  props: ['disabled'],
  setup(_, { slots, attrs }) { return () => h('button', { ...attrs }, slots.default?.()); },
});

const installGlobals = () => {
  Object.assign(globalThis, {
    computed,
    ref,
    watch,
    watchEffect,
    onMounted,
    onBeforeUnmount,
    storeToRefs,
    useDriveStore: () => ({ isReady: true }),
    useDriveSearchStore,
    useDriveFileStore: () => ({ search: mocks.search }),
    useHotkeyStore: () => ({ registerHotkey: vi.fn() }),
    isDriveAsset,
    isDriveWidget,
    AssetContextActionsFactory: (file: typeof first) => mocks.actions.get(file.id) ?? [],
    WidgetContextActionsFactory: (file: DriveFile) => mocks.actions.get(file.id) ?? [],
    stripFileExtension: (name: string) => name.replace(/\.\w+$/, ''),
    toggleFile: mocks.opened,
    isEditableElement: () => false,
    AppPropertiesTypes: { ASSET: 'asset', WIDGET: 'widget' },
    AssetPropertiesKinds: { COMPLEX: 'complex' },
  });
};

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  mocks.actions.clear();
  mocks.search.mockReset();
  mocks.opened.mockReset();
  vi.restoreAllMocks();
});

const makeAction = (id: string, label: string, pinned: boolean, action = vi.fn()) => ({ id, label, action, disabled: false, pinned, alwaysVisible: true });
const mountSearch = async (realModal = false) => {
  setActivePinia(createPinia());
  store = useDriveSearchStore();
  store.addRecentSelected(first);
  store.addRecentSelected(second);
  store.showSearchModal('assets');
  mocks.actions.set(first.id, [makeAction('scene', 'Add to scene', true), makeAction('panel', 'Add to panel', true), makeAction('more', 'More action', false)]);
  mocks.actions.set(second.id, [makeAction('scene-two', 'Add to scene', true), makeAction('panel-two', 'Add to panel', true), makeAction('more-two', 'More action', false)]);
  installGlobals();
  wrapper = mount(DriveDirectorySearch, {
    global: { plugins: realModal ? [createVuestic()] : [], components: { ContextPanel, ItemSelector }, stubs: {
      VaModal: realModal ? false : Modal,
      VaCard: passthrough,
      VaCardTitle: passthrough,
      VaCardContent: passthrough,
      VaButton: Button,
      VaButtonGroup: passthrough,
      VaIcon: passthrough,
      VaInput: defineComponent({
        props: ['modelValue'],
        emits: ['update:modelValue'],
        setup(props, { emit, attrs }) { return () => h('input', { ...attrs, value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) }); },
      }),
      VaButtonDropdown: Dropdown,
      VaList: passthrough,
      VaListItem: ListItem,
      VaListItemSection: passthrough,
      VaListItemLabel: passthrough,
      VaInnerLoading: passthrough,
      VaScrollContainer: passthrough,
    } },
  });
  await flushPromises();
  await nextTick();
  return wrapper;
};

describe('driveDirectorySearch action interactions', () => {
  it('releases real Vuestic keyup listeners across replacements and dismissals', async () => {
    const target: EventTarget = window;
    const added = vi.spyOn(target, 'addEventListener');
    const removed = vi.spyOn(target, 'removeEventListener');
    const retained = () => {
      const listeners = new Set(added.mock.calls.filter(([type]) => type === 'keyup').map(([, listener]) => listener));
      for (const [type, listener] of removed.mock.calls) {
        if (type === 'keyup')
          listeners.delete(listener);
      }
      return listeners.size;
    };
    const view = await mountSearch(true);
    expect(view.getComponent(VaModal).props('modelValue')).toBe(true);
    expect(retained()).toBe(1);
    for (let i = 0; i < 3; i++) {
      store.showSearchModal('assets');
      await nextTick();
      expect(retained()).toBe(1);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }));
      store.showSearchModal('widgets');
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(store.activeSearch?.mode).toBe('widgets');
      expect(retained()).toBe(1);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(store.activeSearch).toBeUndefined();
      expect(retained()).toBe(0);
    }
    store.showSearchModal();
    await nextTick();
    expect(retained()).toBe(1);
    view.unmount();
    wrapper = undefined;
    expect(retained()).toBe(0);
  });

  it('keeps linked results visible but blocks pointer and keyboard selection', async () => {
    const view = await mountSearch();
    store.addRecentSelected(group);
    store.addRecentSelected(linkedWidget);
    const picking = store.promptToSearch('widgets', file => file.id === linkedWidget.id ? 'Linked here' : '');
    await nextTick();
    expect(view.text()).toContain('Choose actor…');
    expect(view.text()).not.toContain('First');
    const linked = view.get('[aria-disabled="true"]');
    expect(linked.text()).toContain('Linked here');
    await linked.trigger('click');
    await view.get('input').trigger('keydown', { key: 'Enter', code: 'Enter' });
    expect(store.activeSearch).toBeDefined();
    expect(mocks.opened).not.toHaveBeenCalled();
    await view.get('input').trigger('keydown', { key: 'ArrowDown', code: 'ArrowDown' });
    await view.get('input').trigger('keydown', { key: 'Enter', code: 'Enter' });
    await expect(picking).resolves.toEqual(group);
    expect(store.activeSearch).toBeUndefined();
    expect(mocks.opened).not.toHaveBeenCalled();
  });

  it('ignores stale modal events and restores widget browsing actions after dismissal', async () => {
    const view = await mountSearch();
    store.addRecentSelected(group);
    const action = makeAction('widget', 'Open widget', true);
    mocks.actions.set(group.id, [action]);
    const asset = store.promptToSearch('assets');
    await nextTick();
    expect(view.text()).not.toContain('Group');
    const oldModal = view.getComponent(Modal);
    const oldSelector = view.getComponent(ItemSelector);
    const widget = store.promptToSearch('widgets');
    oldModal.vm.$emit('cancel');
    oldModal.vm.$emit('update:modelValue', false);
    oldSelector.vm.$emit('update:selected', group);
    await expect(asset).rejects.toThrow('Search cancelled');
    await nextTick();
    expect(view.text()).toContain('Choose actor…');
    expect(view.find('.context-panel').exists()).toBe(false);
    const shortcut = () => window.dispatchEvent(new KeyboardEvent('keydown', { cancelable: true, altKey: true, code: 'Digit1' }));
    shortcut();
    expect(action.action).not.toHaveBeenCalled();
    view.getComponent(Modal).vm.$emit('update:modelValue', false);
    await expect(widget).rejects.toThrow('Search cancelled');
    store.showSearchModal('widgets');
    await nextTick();
    expect(view.text()).toContain('Files');
    expect(view.text()).not.toContain('Choose actor…');
    expect(view.find('.context-panel').exists()).toBe(true);
    shortcut();
    expect(action.action).toHaveBeenCalledOnce();
    await view.get('.item-selector__item').trigger('click');
    expect(mocks.opened).toHaveBeenCalledExactlyOnceWith(group, group.name);
  });

  it('cancels the active picker on modal cancel or the search toggle shortcut', async () => {
    const view = await mountSearch();
    const firstPicker = store.promptToSearch('assets');
    await nextTick();
    view.getComponent(Modal).vm.$emit('cancel');
    await expect(firstPicker).rejects.toThrow('Search cancelled');
    const nextPicker = store.promptToSearch('widgets');
    await nextTick();
    window.dispatchEvent(new KeyboardEvent('keydown', { shiftKey: true, code: 'KeyW' }));
    await expect(nextPicker).rejects.toThrow('Search cancelled');
    expect(store.activeSearch).toBeUndefined();
    expect(mocks.opened).not.toHaveBeenCalled();
  });

  it('updates Recent files for shortcut, direct button, and More action while retaining modal and query', async () => {
    const view = await mountSearch();
    const input = view.get('input');
    mocks.search.mockResolvedValue([first, second]);
    await input.setValue('asset query');
    await new Promise(resolve => setTimeout(resolve, 450));
    await nextTick();

    expect(mocks.search).toHaveBeenCalled();
    const action = mocks.actions.get(first.id)![0]!.action;
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, altKey: true, code: 'Digit1', key: '1' }));
    expect(action).toHaveBeenCalledOnce();
    expect(store.recentSelected[0]?.id).toBe(first.id);
    expect(store.activeSearch).toBeDefined();
    expect(input.element).toHaveProperty('value', 'asset query');

    await view.get('input').trigger('keydown', { key: 'ArrowDown', code: 'ArrowDown' });
    await nextTick();
    await view.findAll('.context-panel')[1]!.find('.context-panel__pinned-action button').trigger('click');
    const secondAction = mocks.actions.get(second.id)![1]!.action;
    const moreOnlyAction = mocks.actions.get(second.id)![2]!.action;
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, altKey: true, code: 'Digit2', key: '2' }));
    expect(secondAction).toHaveBeenCalledOnce();
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, altKey: true, code: 'Digit3', key: '3' }));
    expect(moreOnlyAction).not.toHaveBeenCalled();
    expect(store.recentSelected[0]?.id).toBe(second.id);
    expect(mocks.actions.get(second.id)![0]!.action).toHaveBeenCalledOnce();
    expect(store.recentSelected[0]?.id).toBe(second.id);
    expect(store.activeSearch).toBeDefined();
    expect(input.element).toHaveProperty('value', 'asset query');

    const firstPanel = view.findAll('.context-panel')[0]!;
    const moreAction = mocks.actions.get(first.id)![2]!.action;
    expect(firstPanel.find('.dropdown-stub__menu').exists()).toBe(false);
    await firstPanel.get('[aria-label="More actions"]').trigger('click');
    expect(firstPanel.find('.dropdown-stub__menu').exists()).toBe(true);
    await firstPanel.findAll('button').find(button => button.text() === 'More action')!.trigger('click');
    expect(moreAction).toHaveBeenCalledOnce();
    expect(store.recentSelected[0]?.id).toBe(first.id);
    expect(store.activeSearch).toBeDefined();
    expect(input.element).toHaveProperty('value', 'asset query');
  });

  it('shows shortcut hints only for the active result', async () => {
    const view = await mountSearch();
    const panels = view.findAll('.context-panel');
    const hintSnapshots = () => panels.map(panel => panel.findAll('.context-panel__shortcut').map(hint => ({ label: hint.text(), inactive: hint.classes().includes('context-panel__shortcut--inactive') })));

    expect(hintSnapshots()).toEqual([[{ label: 'Alt+1', inactive: false }, { label: 'Alt+2', inactive: false }], [{ label: 'Alt+1', inactive: true }, { label: 'Alt+2', inactive: true }]]);

    await view.get('input').trigger('keydown', { key: 'ArrowDown', code: 'ArrowDown' });
    await nextTick();
    expect(hintSnapshots()).toEqual([[{ label: 'Alt+1', inactive: true }, { label: 'Alt+2', inactive: true }], [{ label: 'Alt+1', inactive: false }, { label: 'Alt+2', inactive: false }]]);
  });
});

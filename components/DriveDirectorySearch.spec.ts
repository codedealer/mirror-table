// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import ContextPanel from './ContextPanel.vue';
import DriveDirectorySearch from './DriveDirectorySearch.vue';
import ItemSelector from './ItemSelector.vue';

const mocks = vi.hoisted(() => ({
  recent: [] as Array<{ id: string; name: string }>,
  actions: new Map<string, Array<{ id: string; label: string; action: () => void; disabled: boolean; pinned: boolean; alwaysVisible: boolean }>>(),
  search: vi.fn(),
  opened: vi.fn(),
}));

const first = { id: 'one', name: 'First.asset' };
const second = { id: 'two', name: 'Second.asset' };
let modalState: ReturnType<typeof ref<boolean>>;
let mode: ReturnType<typeof ref<string>>;
let recentSelected: { value: Array<typeof first> };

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

const installGlobals = (selectionStatus?: (file: typeof first) => string) => {
  Object.assign(globalThis, {
    computed,
    ref,
    watch,
    watchEffect,
    onMounted,
    onBeforeUnmount,
    storeToRefs: (store: Record<string, unknown>) => store,
    useDriveStore: () => ({ isReady: true }),
    useDriveSearchStore: () => ({
      selectionStatus,
      searchModalState: modalState,
      searchModalMode: mode,
      recentSelected,
      addRecentSelected: (file: typeof first) => {
        recentSelected.value = [file, ...recentSelected.value.filter(item => item.id !== file.id)].slice(0, 10);
      },
      isPendingSelection: false,
      resolve: vi.fn(),
      reject: vi.fn(),
    }),
    useDriveFileStore: () => ({ search: mocks.search }),
    useHotkeyStore: () => ({ registerHotkey: vi.fn() }),
    useDebounceFn: (fn: (...args: unknown[]) => unknown) => fn,
    isDriveAsset: () => true,
    isDriveWidget: () => !!selectionStatus,
    AssetContextActionsFactory: (file: typeof first) => mocks.actions.get(file.id) ?? [],
    WidgetContextActionsFactory: () => [],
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
  mocks.recent = [];
  mocks.actions.clear();
  mocks.search.mockReset();
  mocks.opened.mockReset();
  vi.restoreAllMocks();
});

const makeAction = (id: string, label: string, pinned: boolean, action = vi.fn()) => ({ id, label, action, disabled: false, pinned, alwaysVisible: true });
const mountSearch = async (selectionStatus?: (file: typeof first) => string) => {
  modalState = ref(true);
  mode = ref('assets');
  recentSelected = ref([second, first]);
  mocks.actions.set(first.id, [makeAction('scene', 'Add to scene', true), makeAction('panel', 'Add to panel', true), makeAction('more', 'More action', false)]);
  mocks.actions.set(second.id, [makeAction('scene-two', 'Add to scene', true), makeAction('panel-two', 'Add to panel', true), makeAction('more-two', 'More action', false)]);
  installGlobals(selectionStatus);
  wrapper = mount(DriveDirectorySearch, {
    global: { components: { ContextPanel, ItemSelector }, stubs: {
      VaModal: passthrough,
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
  it('keeps linked results visible but blocks pointer and keyboard selection', async () => {
    const view = await mountSearch(file => file.id === second.id ? 'Linked here' : '');
    const linked = view.get('[aria-disabled="true"]');
    expect(linked.text()).toContain('Linked here');
    await linked.trigger('click');
    await view.get('input').trigger('keydown', { key: 'Enter', code: 'Enter' });
    expect(modalState.value).toBe(true);
    expect(mocks.opened).not.toHaveBeenCalled();
    await view.get('input').trigger('keydown', { key: 'ArrowDown', code: 'ArrowDown' });
    await view.get('input').trigger('keydown', { key: 'Enter', code: 'Enter' });
    expect(modalState.value).toBe(false);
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
    expect(recentSelected.value[0]?.id).toBe(first.id);
    expect(modalState.value).toBe(true);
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
    expect(recentSelected.value[0]?.id).toBe(second.id);
    expect(mocks.actions.get(second.id)![0]!.action).toHaveBeenCalledOnce();
    expect(recentSelected.value[0]?.id).toBe(second.id);
    expect(modalState.value).toBe(true);
    expect(input.element).toHaveProperty('value', 'asset query');

    const firstPanel = view.findAll('.context-panel')[0]!;
    const moreAction = mocks.actions.get(first.id)![2]!.action;
    expect(firstPanel.find('.dropdown-stub__menu').exists()).toBe(false);
    await firstPanel.get('[aria-label="More actions"]').trigger('click');
    expect(firstPanel.find('.dropdown-stub__menu').exists()).toBe(true);
    await firstPanel.findAll('button').find(button => button.text() === 'More action')!.trigger('click');
    expect(moreAction).toHaveBeenCalledOnce();
    expect(recentSelected.value[0]?.id).toBe(first.id);
    expect(modalState.value).toBe(true);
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

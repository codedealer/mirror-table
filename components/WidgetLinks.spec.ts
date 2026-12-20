// @vitest-environment jsdom
import type { Ref } from 'vue';
import type { DriveWidget } from '~/models/types';
import type { WidgetLink, WidgetTarget } from '~/models/WidgetLink';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, onScopeDispose, reactive, ref, shallowRef, toRef, watchEffect } from 'vue';
import { WidgetNimbleGroupActorPlayerFactory } from '~/models/NimbleGroup';
import { AssetPropertiesKinds, DataRetrievalStrategies, isDriveAsset, ModalWindowStatus, TableModes } from '~/models/types';
import { WindowFactory } from '~/models/Window';
import { useDriveSearchStore } from '~/stores/drive-tree-search-store';
import { useWindowStore } from '~/stores/window-store';
import AssetWidgetLinkRow from './AssetWidgetLinkRow.vue';
import AssetWidgetLinks from './AssetWidgetLinks.vue';
import TableWidgetsCandelaPlayer from './TableWidgetsCandelaPlayer.vue';
import TableWidgetsControls from './TableWidgetsControls.vue';
import TableWidgetsMarkdownWidget from './TableWidgetsMarkdownWidget.vue';
import TableWidgetsNimbleGroup from './TableWidgetsNimbleGroup.vue';
import TableWidgetsNimbleGroupContent from './TableWidgetsNimbleGroupContent.vue';
import WidgetLinkPlacement from './WidgetLinkPlacement.vue';
import WindowContainerMarkdown from './WindowContainerMarkdown.vue';

vi.mock('~/composables/useDriveMedia', () => ({ useDriveMedia: () => ({ media: ref(), error: ref() }) }));
vi.mock('./WindowContainerMarkdownForm.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./WindowContainerMarkdownMeta.vue', () => ({ default: { template: '<div />' } }));

const container = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) });
const global = {
  components: {
    AssetWidgetLinks,
    AssetWidgetLinkRow,
    TableWidgetsControls,
    TableWidgetsNimbleGroupContent,
    WidgetLinkPlacement,
    VaButton: { template: '<button><slot /></button>' },
    VaModal: { template: '<div role="dialog"><slot /><slot name="footer" /></div>' },
    VaCard: container,
    VaCardContent: container,
    VaCardBlock: container,
    VaScrollContainer: container,
    DriveThumbnail: { props: ['file'], template: '<img :src="file?.id">' },
  },
  stubs: {
    VaSpacer: true,
    VaIcon: true,
    VaBadge: true,
    VaPopover: true,
    VaInput: true,
    ContextPanel: true,
    WindowTrashedBanner: true,
    WindowContainerMarkdownContent: true,
    TableWidgetsNimbleGroupAvatar: true,
    MarkdownRenderer: true,
  },
};
const base = { owner: 'owner', rank: 0, enabled: true, privateContent: 'SECRET', content: 'BODY' };
const avatar = { id: 'portrait', nativeHeight: 40, nativeWidth: 40, scaleX: 1, scaleY: 1 };
const markdown = { ...base, id: 'md', fileId: 'drive-md', template: 'markdown' as const, avatar };
const candela = { ...base, id: 'ca', fileId: 'drive-ca', template: 'candela-player' as const, player: { name: 'Ilia', role: 'Slink', speciality: 'Criminal', marks: { body: 0, mind: 0, bleed: 0 }, scars: 0, avatar } };
const group = { ...base, id: 'ng', fileId: 'drive-ng', template: 'nimble-group' as const, actors: ['Jade', 'Reed'].map((name, i) => ({ ...WidgetNimbleGroupActorPlayerFactory(name, i), name, enabled: true, role: 'Ranger', privateContent: 'SECRET', avatar })) };
const widgets = [markdown, candela, group];
const targets: WidgetTarget[] = [
  { kind: 'markdown', widgetId: 'md' },
  { kind: 'candela-player', widgetId: 'ca' },
  { kind: 'nimble-actor', widgetId: 'ng', actorId: 'Reed' },
];
const links = ref<WidgetLink[]>([]);
const table = reactive({ mode: 'own' });
const addAsset = vi.fn();
const addScreen = vi.fn();
const widgetFile = (widget: typeof widgets[number]): DriveWidget => ({
  id: widget.fileId,
  name: 'Lanterns',
  loading: false,
  loadedAt: 0,
  originalFilename: '',
  ownedByMe: true,
  shared: false,
  trashed: false,
  appProperties: { type: 'widget', template: widget.template, firestoreId: widget.id },
});
const asset = (id: string) => ({ id, name: id, appProperties: { type: 'asset', kind: 'complex', preview: avatar as typeof avatar | null }, capabilities: { canDownload: true } });
const files = reactive<Record<string, ReturnType<typeof asset>>>({});
const ledger = {
  pickerLinks: () => ({ data: links, error: ref() }),
  byAsset: (id: () => string) => ({ data: computed(() => links.value.filter(l => l.assetId === id())), error: ref() }),
  byTarget: (target: () => WidgetTarget) => ({ data: computed(() => links.value.find(l => l.kind === target().kind && l.widgetId === target().widgetId && l.actorId === target().actorId)), error: ref() }),
  create: async (link: WidgetLink) => links.value.push(link),
  remove: async (link: WidgetLink) => { links.value = links.value.filter(l => l !== link); },
};
const windowView = () => mount(WindowContainerMarkdown, { global, props: { window: WindowFactory('asset', 'Asset', { type: 'markdown', editing: false }) } });
const place = '[title="Add to Scene"]';
const openAsset = '[title="Open Asset in a window"]';
const titleScreen = '[title="Make a Title Screen"]';

beforeEach(() => {
  setActivePinia(createPinia());
  table.mode = TableModes.OWN;
  links.value = [];
  files.asset = asset('asset');
  vi.clearAllMocks();
  const getWidget = (id: string) => widgets.find(w => w.id === id) ?? null;
  const globals = {
    computed,
    toRef,
    watchEffect,
    onScopeDispose,
    ref,
    shallowRef,
    DataRetrievalStrategies,
    TableModes,
    isDriveAsset,
    AssetPropertiesKinds,
    ModalWindowStatus,
    WindowFactory,
    useWindowStore,
    useWidgetLinkStore: () => ledger,
    useTableStore: () => table,
    useSceneStore: () => ({ addAsset, addScreen }),
    useUserStore: () => ({ user: { uid: 'owner' } }),
    useDriveTreeStore: () => ({}),
    useDriveSearchStore,
    useWindowContextActions: () => ({ actions: [] }),
    useWidgetStore: () => ({ getWidget, observeOwnedWidget: (id: string) => computed(() => getWidget(id)) }),
    useDriveFile: (id: Ref<string>) => ({ file: computed(() => id.value === 'drive-md' ? { name: 'Field notes.md' } : files[id.value]) }),
    usePreviewImage: (preview: Ref<unknown>) => ({ file: preview, isLoading: ref(false), error: ref() }),
  };
  for (const [key, value] of Object.entries(globals)) vi.stubGlobal(key, value);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('owner widget links', () => {
  it('releases the link button silently on replacement and dismissal', async () => {
    const view = windowView();
    const button = view.get('[aria-label="Link widget or actor"]');
    const store = useDriveSearchStore();
    await button.trigger('click');
    expect(button.attributes('disabled')).toBeDefined();
    const old = store.activeSearch!;
    store.showSearchModal();
    await flushPromises();
    expect(button.attributes('disabled')).toBeUndefined();
    await button.trigger('click');
    old.select(widgetFile(markdown));
    store.activeSearch!.cancel();
    await flushPromises();
    expect(button.attributes('disabled')).toBeUndefined();
    expect(view.find('[role="status"]').exists()).toBe(false);
    expect(links.value).toEqual([]);
    view.unmount();
  });

  it('distinguishes existing links and cancels actor selection without changing the list', async () => {
    links.value = targets.map(target => ({ ...target, assetId: target.kind === 'markdown' ? 'asset' : 'other' }));
    const view = windowView();
    await view.get('[aria-label="Link widget or actor"]').trigger('click');
    const picker = useDriveSearchStore().activeSearch!;
    expect(picker.status?.(widgetFile(markdown))).toBe('Linked here');
    expect(picker.status?.(widgetFile(candela))).toBe('Linked to another asset');
    expect(picker.status?.(widgetFile(group))).toBe('');
    picker.select(widgetFile(group));
    await flushPromises();
    const modal = view.get('[role="dialog"]');
    expect(modal.text()).toContain('Lanterns');
    expect(modal.text()).toContain('Linked to another asset');
    expect(modal.find('[aria-label="Link Reed"]').exists()).toBe(false);
    expect(modal.find('[aria-label="Link Jade"]').exists()).toBe(true);
    await modal.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click');
    expect(view.find('[role="dialog"]').exists()).toBe(false);
    expect(links.value).toHaveLength(3);
    view.unmount();
  });
  it('selects all templates, shows metadata only, focuses existing editors and unlinks just one association', async () => {
    const view = windowView();
    for (const widget of widgets) {
      await view.get('[aria-label="Link widget or actor"]').trigger('click');
      useDriveSearchStore().activeSearch!.select(widgetFile(widget));
      await flushPromises();
    }
    expect(view.findAll('.widget-links article')).toHaveLength(2);
    await view.get('[role="dialog"] [aria-label="Link Reed"]').trigger('click');
    await flushPromises();
    expect(links.value).toEqual(targets.map(target => ({ ...target, assetId: 'asset' })));
    expect(view.text()).toContain('Field notes.md');
    expect(view.text()).toContain('IliaCandela · Slink · Criminal');
    expect(view.text()).toContain('ReedNimble actor · Ranger · player');
    expect(view.text()).not.toMatch(/SECRET|BODY/);
    expect(view.findAll('img[src="portrait"]')).toHaveLength(3);
    const windows = useWindowStore();
    windows.openWidgetEditor('drive-ng', 'Jade');
    for (const name of ['Field notes.md', 'Ilia', 'Reed'])
      await view.get(`[aria-label="Edit ${name}"]`).trigger('click');
    expect(windows.windows.map(w => w.id)).toEqual(['drive-ng', 'drive-md', 'drive-ca']);
    expect(windows.windows[0].content.data).toEqual({ actorId: 'Reed' });
    await view.get('[aria-label="Unlink Reed"]').trigger('click');
    await flushPromises();
    expect(view.findAll('article')).toHaveLength(2);
    expect(links.value.map(l => l.widgetId)).toEqual(['md', 'ca']);
    expect(group.actors).toHaveLength(2);
    view.unmount();
  });

  it('keeps missing targets removable and hides management outside owner complex assets', async () => {
    links.value = [{ kind: 'nimble-actor', widgetId: 'ng', actorId: 'gone', assetId: 'asset' }, { kind: 'markdown', widgetId: 'missing', assetId: 'asset' }];
    const view = windowView();
    expect(view.findAll('[title="Edit widget"]')).toHaveLength(0);
    expect(view.text()).toContain('Unavailable link');
    await view.get('[aria-label="Unlink gone"]').trigger('click');
    expect(links.value).toHaveLength(1);
    files.asset.appProperties.kind = 'text';
    await nextTick();
    expect(view.find('section').exists()).toBe(false);
    files.asset.appProperties.kind = 'complex';
    table.mode = TableModes.VIEW;
    await nextTick();
    expect(view.find('section').exists()).toBe(false);
    view.unmount();
  });

  it('opens the linked asset and offers eligible scene and title actions for each widget or actor', async () => {
    links.value = targets.map((target, i) => ({ ...target, assetId: `asset-${i}` }));
    for (const item of links.value) files[item.assetId] = asset(item.assetId);
    const views = [
      mount(TableWidgetsMarkdownWidget, { global, props: { panel: 'left', widget: markdown } }),
      mount(TableWidgetsCandelaPlayer, { global, props: { panel: 'left', widget: candela } }),
      mount(TableWidgetsNimbleGroup, { global, props: { panel: 'left', widget: group } }),
    ];
    const rows = views[2].findAll('article');
    expect(rows[0].find(place).exists()).toBe(false);
    expect(rows[1].get(place).attributes('aria-label')).toContain('asset-2');
    for (const [i, view] of views.entries()) {
      expect(view.findAll(place)).toHaveLength(1);
      for (const selector of [place, openAsset, titleScreen])
        expect(view.get(selector).attributes('color')).toBe('secondary');
      await view.get(openAsset).trigger('click');
      await view.get(openAsset).trigger('click');
      expect(useWindowStore().windows[i]).toMatchObject({ id: `asset-${i}`, active: true, content: { type: 'markdown', editing: false } });
      await view.get(titleScreen).trigger('click');
      expect(addScreen).toHaveBeenLastCalledWith(`asset-${i}`, avatar.id);
      await view.get(place).trigger('click');
      expect(addAsset).toHaveBeenLastCalledWith(files[`asset-${i}`]);
    }
    files['asset-0'].appProperties.preview = null;
    files['asset-1'].capabilities.canDownload = false;
    links.value.pop();
    await nextTick();
    for (const view of views) expect(view.find(place).exists()).toBe(false);
    expect(views[0].find(openAsset).exists()).toBe(true);
    expect(views[0].find(titleScreen).exists()).toBe(false);
    expect(views[1].find(titleScreen).exists()).toBe(true);
    expect(views[2].find(openAsset).exists()).toBe(false);
    expect(views[2].find(titleScreen).exists()).toBe(false);
    files['asset-0'].appProperties.preview = avatar;
    files['asset-1'].capabilities.canDownload = true;
    links.value.push({ ...targets[2], assetId: 'asset-2' });
    table.mode = TableModes.VIEW;
    await nextTick();
    for (const view of views) {
      expect(view.find(place).exists()).toBe(false);
      expect(view.find(openAsset).exists()).toBe(false);
      expect(view.find(titleScreen).exists()).toBe(false);
      view.unmount();
    }
  });
});

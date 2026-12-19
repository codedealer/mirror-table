<script setup lang="ts">
type LinkKind = 'Markdown' | 'Candela' | 'Nimble actor';
interface AssetLink {
  id: number;
  kind: LinkKind;
  title: string;
  subtitle: string;
  scope: string;
}

// Fixture-only values mirror production widget models; this lab never mounts their live stores.
const targets: AssetLink[] = [
  { id: 1, kind: 'Markdown', title: 'Aster Vale — field notes.md', subtitle: 'Field notes', scope: 'Whole widget' },
  { id: 2, kind: 'Candela', title: 'Mara Voss', subtitle: 'Face · Investigator', scope: 'Whole widget' },
  { id: 3, kind: 'Nimble actor', title: 'Ashwing', subtitle: 'Skirmisher · The Lanterns', scope: 'Actor: actor-ashwing' },
  { id: 4, kind: 'Markdown', title: 'Observatory log', subtitle: 'Expedition notes', scope: 'Whole widget' },
  { id: 5, kind: 'Candela', title: 'Jon Bell', subtitle: 'Scholar · Professor', scope: 'Whole widget' },
  { id: 6, kind: 'Nimble actor', title: 'Briar', subtitle: 'Guardian · The Lanterns', scope: 'Actor: actor-briar' },
];
const linkedIds = reactive(new Set([1, 2, 3]));
const unlinkedIds = reactive(new Set<number>());
const rows = computed(() => targets.filter(target => linkedIds.has(target.id) || unlinkedIds.has(target.id)));
const available = computed(() => targets.filter(target => !rows.value.includes(target)));
const compact = ref(false);
const previewIcons: Record<LinkKind, string> = { 'Markdown': 'article', 'Candela': 'face_3', 'Nimble actor': 'smart_toy' };
const picking = ref(false);
const assetVisible = ref(true);
const eligibleAsset = ref(true);
const showMetadata = ref(false);
const activity = ref('Choose a target action to preview its result.');
const assetWindow = ref<HTMLElement>();

const openAsset = async () => {
  assetVisible.value = true;
  await nextTick();
  assetWindow.value?.focus();
};
const closeAsset = () => {
  assetVisible.value = false;
  picking.value = false;
  unlinkedIds.clear();
};
const linkTarget = (target: AssetLink) => {
  linkedIds.add(target.id);
  unlinkedIds.delete(target.id);
  picking.value = false;
  activity.value = `Linked ${target.title} to Aster Vale.`;
};
const widgetMetadata = reactive({ markdown: false, candela: false, nimble: false });
const toggleWidgetMetadata = (kind: keyof typeof widgetMetadata) => {
  widgetMetadata[kind] = !widgetMetadata[kind];
};
const editAsset = () => {
  activity.value = 'Edit asset (illustrative local action; no editor or data is opened).';
};
const toggleMetadata = () => {
  showMetadata.value = !showMetadata.value;
  activity.value = showMetadata.value ? 'Showing fixture asset metadata.' : 'Hid fixture asset metadata.';
};
const editLink = (link: AssetLink) => {
  activity.value = `Edit ${link.title} · ${link.scope} (illustrative local action).`;
};
const removeLink = (link: AssetLink) => {
  linkedIds.delete(link.id);
  unlinkedIds.add(link.id);
  activity.value = `Unlinked ${link.title} from Aster Vale. The widget was not deleted.`;
};
const placeLink = (target: string) => {
  activity.value = `Added Aster Vale to the scene from ${target} (local preview only).`;
};
</script>

<template>
  <div class="prototype">
    <VaAlert color="info" icon="science" class="prototype__notice">
      Local fixtures only · copied from production asset-window and widget layouts · no live data or persistence.
    </VaAlert>

    <VaSwitch v-model="compact" size="small" label="Preview at 450px" />
    <div class="surface-layout" :class="{ 'surface-layout--compact': compact }">
      <section v-if="assetVisible" ref="assetWindow" class="window-container asset-window" tabindex="-1" aria-labelledby="asset-title">
        <header class="asset-window__titlebar asset-modal__title">
          <h2 id="asset-title">
            Aster Vale — Complex asset
          </h2>
          <VaIcon name="cloud_done" title="Asset is up to date" aria-label="Asset is up to date" />
          <VaButton preset="plain" size="small" color="secondary" icon="close" title="Close asset" aria-label="Close asset" @click="closeAsset" />
        </header>

        <!-- WindowContainerMarkdown: compact actions followed by document content. -->
        <div class="asset-window__body">
          <div class="markdown-actions" role="group" aria-label="Asset Markdown actions">
            <VaButton preset="plain" icon="edit" size="small" aria-label="Edit asset" title="Edit (local preview)" @click="editAsset" />
            <VaSpacer />
            <VaButton preset="plain" :icon="showMetadata ? 'info' : 'info_outline'" size="small" :aria-label="showMetadata ? 'Hide asset metadata' : 'Show asset metadata'" @click="toggleMetadata" />
            <VaButton preset="plain" icon="more_vert" size="small" aria-label="More asset actions (illustrative)" title="More actions" @click="activity = 'Asset context actions are illustrative only.'" />
          </div>
          <div v-if="showMetadata" class="asset-metadata" role="status">
            Markdown document · {{ linkedIds.size }} linked widget targets · local fixture
          </div>
          <div class="asset-document">
            <div class="asset-document__content">
              <h3>Aster Vale</h3>
              <p>Field notes from the western road.</p>
              <p>The old observatory is still standing. Someone has lit a fire in the lower room.</p>
              <p>At dusk, a messenger arrived carrying the brass seal of the Vale family.</p>
            </div>
          </div>

          <section class="linked-targets" aria-labelledby="linked-heading">
            <div class="markdown-actions">
              <h3 id="linked-heading">
                Linked widgets <span>{{ linkedIds.size }}</span>
              </h3>
              <VaSpacer />
              <VaButton
                preset="outlined"
                color="primary-dark"
                size="small"
                :icon="picking ? 'close' : 'add'"
                :title="picking ? 'Close picker' : 'Link widget or actor'"
                :aria-label="picking ? 'Close picker' : 'Link widget or actor'"
                :aria-expanded="picking"
                @click="picking = !picking"
              />
            </div>
            <div v-if="picking" class="target-picker" role="group" aria-label="Link a widget or actor to Aster Vale">
              <article v-for="target in available" :key="target.id" class="linked-target">
                <VaAvatar size="small" color="primary-dark" :icon="previewIcons[target.kind]" aria-hidden="true" />
                <div class="linked-target__info">
                  <strong>{{ target.title }}</strong><small>{{ target.kind }} · {{ target.subtitle }}</small>
                </div>
                <VaButton preset="plain" icon="link" size="small" :title="`Link ${target.title}`" :aria-label="`Link ${target.title}`" @click="linkTarget(target)" />
              </article>
              <p v-if="!available.length" class="empty">
                No more widgets or actors available.
              </p>
            </div>
            <article v-for="link in rows" :key="link.id" class="linked-target" :class="{ 'linked-target--unlinked': unlinkedIds.has(link.id) }">
              <VaAvatar size="small" color="primary-dark" :icon="previewIcons[link.kind]" aria-hidden="true" />
              <div class="linked-target__info">
                <strong>{{ link.title }}</strong>
                <small v-if="unlinkedIds.has(link.id)">Unlinked · Widget not deleted</small>
                <small v-else>{{ link.kind }} · {{ link.subtitle }}</small>
              </div>
              <VaButton v-if="unlinkedIds.has(link.id)" preset="plain" color="primary-dark" size="small" icon="undo" :aria-label="`Undo unlink ${link.title}`" @click="linkTarget(link)">
                Undo
              </VaButton>
              <div v-else class="linked-target__actions">
                <VaButton preset="plain" size="small" icon="edit" :aria-label="`Edit ${link.title}`" title="Edit link" @click="editLink(link)" />
                <VaButton preset="plain" size="small" icon="link_off" :aria-label="`Unlink ${link.title}`" title="Unlink without deleting the widget" @click="removeLink(link)" />
              </div>
            </article>
            <p v-if="!rows.length" class="empty">
              No widget links.
            </p>
          </section>
        </div>
      </section>

      <div v-else>
        <VaButton preset="plain" color="primary-dark" icon="open_in_new" @click="openAsset">
          Open Aster Vale
        </VaButton>
      </div>
      <section class="widget-surfaces" aria-label="Widget previews">
        <article class="window-container widget-window">
          <header class="widget-window__titlebar asset-modal__title">
            <strong>Aster Vale — Markdown widget</strong>
            <VaIcon name="cloud_done" title="Widget is up to date" aria-label="Widget is up to date" />
          </header>
          <div class="widget-window__actions" role="group" aria-label="Markdown widget actions">
            <VaSpacer />
            <VaButton preset="plain" size="small" :icon="widgetMetadata.markdown ? 'info' : 'info_outline'" aria-label="Toggle Markdown widget metadata" @click="toggleWidgetMetadata('markdown')" />
          </div>
          <p v-if="widgetMetadata.markdown" class="widget-window__meta">
            Markdown widget · local fixture
          </p>
          <!-- Production basis: TableWidgetsMarkdownWidget card controls + card block/content + optional avatar. -->
          <article class="widget-card">
            <VaCard outlined :bordered="false" class="card-thin">
              <div class="widget-controls">
                <div class="widget-controls__inner">
                  <VaBadge text="Markdown" color="primary-dark" />
                  <template v-if="linkedIds.has(1)">
                    <VaButton preset="plain" size="small" icon="open_in_new" aria-label="Open linked asset: Aster Vale" title="Open Aster Vale" @click="openAsset" />
                    <VaButton v-if="eligibleAsset" preset="plain" size="small" icon="token" aria-label="Add Aster Vale to scene from Markdown" title="Add to Scene" @click="placeLink('Markdown widget')" />
                  </template>
                  <VaButton preset="plain" size="small" icon="edit" aria-label="Edit Markdown widget (illustrative)" title="Widget controls" @click="activity = 'Markdown widget controls are local illustrations.'" />
                </div>
              </div>
              <VaCardBlock>
                <VaCardContent class="widget-content-layout">
                  <div class="widget-avatar" role="img" aria-label="Aster Vale avatar fixture">
                    <VaIcon name="person" />
                  </div>
                  <div class="widget-content">
                    <h4>Aster Vale</h4><p>Field notes from the western road.</p><p>The old observatory is still standing. Someone has lit a fire in the lower room.</p>
                  </div>
                </VaCardContent>
              </VaCardBlock>
            </VaCard>
          </article>
        </article>
        <!-- Production basis: TableWidgetsCandelaPlayer title block, avatar/content block and four-stat row. -->
        <article class="window-container widget-window">
          <header class="widget-window__titlebar asset-modal__title">
            <strong>Mara Voss — Candela player</strong>
            <VaIcon name="cloud_done" title="Widget is up to date" aria-label="Widget is up to date" />
          </header>
          <div class="widget-window__actions" role="group" aria-label="Candela widget actions">
            <VaSpacer />
            <VaButton preset="plain" size="small" :icon="widgetMetadata.candela ? 'info' : 'info_outline'" aria-label="Toggle Candela widget metadata" @click="toggleWidgetMetadata('candela')" />
          </div>
          <p v-if="widgetMetadata.candela" class="widget-window__meta">
            Candela widget · local fixture
          </p>
          <VaCard outlined :bordered="false" class="card-thin">
            <div class="widget-controls">
              <div class="widget-controls__inner">
                <VaBadge text="Candela" color="primary-dark" />
                <template v-if="linkedIds.has(2)">
                  <VaButton preset="plain" size="small" icon="open_in_new" aria-label="Open linked asset: Aster Vale" title="Open Aster Vale" @click="openAsset" />
                  <VaButton v-if="eligibleAsset" preset="plain" size="small" icon="token" aria-label="Add Aster Vale to scene from Candela" title="Add to Scene" @click="placeLink('Candela widget')" />
                </template>
                <VaButton preset="plain" size="small" icon="edit" aria-label="Edit Candela widget (illustrative)" title="Widget controls" @click="activity = 'Candela widget controls are local illustrations.'" />
              </div>
            </div>
            <VaCardBlock>
              <VaCardContent class="candela-title">
                <p class="candela-title__name">
                  Mara Voss
                </p><p class="candela-title__role">
                  <span>Face:</span> Investigator
                </p>
              </VaCardContent>
            </VaCardBlock>
            <VaCardBlock>
              <VaCardContent class="widget-content-layout">
                <div class="widget-avatar widget-avatar--candela" role="img" aria-label="Mara Voss portrait fixture">
                  <VaIcon name="face_3" />
                </div>
                <div class="widget-content">
                  <div class="candela-stats">
                    <span><VaIcon name="man" /> 2</span><span><VaIcon name="psychology" /> 3</span><span><VaIcon name="wifi_tethering" /> 0</span><span><VaIcon name="healing" /> 1</span>
                  </div>
                  <p>Every locked door has a story. Most are better left unopened.</p>
                </div>
              </VaCardContent>
            </VaCardBlock>
          </VaCard>
        </article>

        <article class="window-container widget-window">
          <header class="widget-window__titlebar asset-modal__title">
            <strong>The Lanterns — Nimble group</strong>
            <VaIcon name="cloud_done" title="Widget is up to date" aria-label="Widget is up to date" />
          </header>
          <div class="widget-window__actions" role="group" aria-label="Nimble widget actions">
            <VaSpacer />
            <VaButton preset="plain" size="small" :icon="widgetMetadata.nimble ? 'info' : 'info_outline'" aria-label="Toggle Nimble widget metadata" @click="toggleWidgetMetadata('nimble')" />
          </div>
          <p v-if="widgetMetadata.nimble" class="widget-window__meta">
            Nimble group · local fixture
          </p>
          <article class="widget-card">
            <VaCard outlined :bordered="false" class="card-thin nimble-widget">
              <div class="widget-controls">
                <div class="widget-controls__inner">
                  <VaBadge text="Nimble · The Lanterns" color="primary-dark" /><VaButton preset="plain" size="small" icon="unfold_less" aria-label="Collapse actor content (illustrative)" />
                </div>
              </div>
              <VaCardContent>
                <article class="nimble-row">
                  <div class="nimble-row__heading">
                    <div class="nimble-avatar" role="img" aria-label="Ashwing avatar fixture">
                      <VaIcon name="smart_toy" />
                    </div>
                    <div class="nimble-row__identity">
                      <strong>Ashwing</strong><small>Skirmisher</small><div class="nimble-row__stats">
                        <span><VaIcon name="directions_run" /> 30</span><span>Wil <b>+2</b></span><span>Str <b>+1</b></span><span>Dex <b>+3</b></span>
                      </div>
                    </div>
                    <div class="nimble-row__controls">
                      <VaButton preset="plain" size="small" icon="edit" aria-label="Edit Ashwing (illustrative)" @click="activity = 'Ashwing actor edit is illustrative only.'" />
                      <template v-if="linkedIds.has(3)">
                        <VaButton preset="plain" size="small" icon="open_in_new" aria-label="Open linked asset: Aster Vale" title="Open Aster Vale" @click="openAsset" />
                        <VaButton v-if="eligibleAsset" preset="plain" size="small" icon="token" aria-label="Add Aster Vale to scene from Ashwing" title="Add to Scene" @click="placeLink('Nimble actor Ashwing · actor-ashwing')" />
                      </template>
                    </div>
                  </div>
                  <div class="nimble-row__resources">
                    <span><VaIcon name="favorite" /> 12 / 12 HP</span><span><VaIcon name="shield" /> Light armor</span>
                  </div>
                  <div class="nimble-row__conditions">
                    <VaChip size="small" color="warning">
                      Watchful
                    </VaChip><VaChip size="small" color="warning">
                      Marked
                    </VaChip>
                  </div>
                  <div class="nimble-row__content">
                    <p>A swift scout who watches the road from the ridgeline.</p>
                  </div>
                </article>
              </VaCardContent>
            </VaCard>
          </article>
        </article>
      </section>
    </div>
    <div class="prototype__controls">
      <VaSwitch v-model="eligibleAsset" size="small" label="Asset can be added to the scene" />
    </div>
    <VaAlert color="secondary" icon="visibility" role="status" aria-live="polite" class="prototype__activity">
      {{ activity }}
    </VaAlert>
  </div>
</template>

<style scoped lang="scss">
.prototype {
  container: lab / inline-size;
  display: grid;
  gap: 0.75rem;
  color: var(--va-text-primary);
}
.prototype__notice,
.prototype__activity {
  margin: 0;
  font-size: 0.78rem;
}
.surface-layout {
  display: grid;
  grid-template-columns: 80ch minmax(0, 1fr);
  align-items: start;
  gap: 0.75rem;
}
.asset-window,
.widget-window {
  position: relative !important;
  inset: auto !important;
  transform: none !important;
  inline-size: 100%;
  block-size: auto;
  min-inline-size: 400px;
  min-block-size: 0;
  max-inline-size: none;
  max-block-size: none;
  resize: none;
  overflow: visible;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--va-background-border);
  border-radius: 3px;
  background: var(--va-background-element);
  box-shadow: 2px 2px 10px #0002;
}
.asset-window {
  container: asset / inline-size;
  max-inline-size: 80ch;
}
.surface-layout--compact .asset-window {
  max-inline-size: 450px;
}
.widget-surfaces {
  display: grid;
  gap: 0.75rem;
  min-inline-size: 0;
}
.asset-window__titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.65rem;
  background: var(--va-background-secondary);
  border-bottom: 1px solid var(--va-background-border);
  cursor: default;
}
.asset-window__titlebar h2 {
  margin: 0;
  flex: 1;
  font-size: 0.9rem;
  font-weight: 600;
}
.asset-window__chrome {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}
.asset-window__chrome :deep(.va-icon) {
  color: var(--va-success);
  font-size: 0.9rem;
}
.asset-window__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: grid;
  gap: 0.55rem;
  padding: 0.65rem;
}
.asset-window__body > .markdown-actions,
.asset-metadata {
  grid-column: 1 / -1;
}
@container asset (min-width: 512px) {
  .asset-window__body {
    grid-template-columns: minmax(0, 1fr) 15rem;
  }
  .asset-window__body .asset-document {
    border-bottom: 0;
  }
  .linked-targets {
    border-inline-start: 1px solid var(--va-background-border);
    padding-inline-start: 0.55rem;
  }
}
.markdown-actions,
.widget-controls__inner {
  display: flex;
  align-items: center;
  gap: 0.2rem;
}
.asset-metadata {
  color: var(--va-secondary);
  font-size: 0.68rem;
}
.asset-document {
  border-bottom: 1px solid var(--va-background-border);
  padding: 0.15rem 0 0.5rem;
}
.linked-target small {
  color: var(--va-secondary);
  font-size: 0.68rem;
}
.asset-document__content {
  padding-inline: 0.5rem;
  font-size: 0.78rem;
}
.asset-document__content h3 {
  margin: 0.2rem 0;
  font-size: 1rem;
}
.asset-document__content p {
  margin: 0.25rem 0;
}
.linked-targets h3 {
  margin: 0;
  font-size: 0.76rem;
  font-weight: 600;
}
.linked-targets h3 span {
  color: var(--va-secondary);
  font-weight: 400;
}
.linked-target {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-inline-size: 0;
  padding: 0.25rem 0.1rem;
  border-bottom: 1px solid var(--va-background-border);
}
.linked-target__info {
  overflow-wrap: anywhere;
  display: grid;
  flex: 1;
  min-inline-size: 0;
}
.linked-target__info strong {
  font-size: 0.75rem;
}
.linked-target__actions {
  display: flex;
}
.linked-target--unlinked .linked-target__info strong {
  text-decoration: line-through;
  color: var(--va-secondary);
}
.asset-window:focus {
  outline: 2px solid var(--va-primary);
}
.target-picker {
  background: var(--va-background-secondary);
  padding-inline: 0.4rem;
}
.empty {
  color: var(--va-secondary);
  font-size: 0.7rem;
}
.widget-window > .widget-card,
.widget-window > :deep(.va-card) {
  min-block-size: 0;
  max-block-size: 36rem;
  overflow-y: auto;
}
.widget-window__titlebar {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.35rem;
  background: var(--va-background-secondary);
  border-bottom: 1px solid var(--va-background-border);
  font-size: 0.78rem;
  cursor: default;
}
.widget-window__titlebar strong {
  flex: 1;
  min-inline-size: 0;
}
.widget-window__titlebar :deep(.va-icon) {
  color: var(--va-success);
}
.widget-window__actions {
  display: flex;
  align-items: center;
  min-height: 1.8rem;
  padding-inline: 0.4rem;
  border-bottom: 1px solid var(--va-background-border);
}
.widget-window__meta {
  margin: 0;
  padding: 0.25rem 0.55rem;
  color: var(--va-secondary);
  font-size: 0.68rem;
}
.widget-card {
  min-inline-size: 0;
}
.widget-controls {
  border-bottom: 1px solid var(--va-background-border);
}
.widget-controls__inner {
  justify-content: flex-end;
  padding: 0.1rem 0.45rem;
}
.widget-controls__inner > :deep(.va-badge) {
  margin-inline-end: auto;
}
.widget-content-layout {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.55rem;
}
.widget-avatar,
.nimble-avatar {
  display: grid;
  place-items: center;
  inline-size: 3.4rem;
  aspect-ratio: 1;
  background: var(--va-background-secondary);
  color: var(--va-primary);
  border-radius: 3px;
}
.widget-avatar--candela {
  color: var(--va-warning);
}
.widget-content {
  min-inline-size: 0;
  font-size: 0.75rem;
}
.widget-content h4,
.widget-content p {
  margin: 0 0 0.25rem;
}
.candela-title {
  padding-bottom: 0 !important;
}
.candela-title__name,
.candela-title__role {
  margin: 0;
}
.candela-title__name {
  font-size: 0.9rem;
}
.candela-title__role {
  color: var(--va-secondary);
  font-size: 0.72rem;
}
.candela-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding-bottom: 0.35rem;
}
.candela-stats span,
.nimble-row__resources span {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.7rem;
}
.candela-stats :deep(.va-icon),
.nimble-row :deep(.va-icon) {
  font-size: 0.85rem;
}
.nimble-widget :deep(.va-card__content) {
  padding-top: 0.25rem;
}
.nimble-row {
  border-top: 1px solid var(--va-background-border);
  padding: 0.35rem 0;
}
.nimble-row__heading {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-inline-size: 0;
}
.nimble-avatar {
  inline-size: 2.5rem;
  color: var(--va-info);
}
.nimble-row__identity {
  display: grid;
  min-inline-size: 0;
  flex: 1;
}
.nimble-row__identity strong {
  font-size: 0.9rem;
  font-weight: 500;
}
.nimble-row__identity small {
  color: var(--va-secondary);
  font-size: 0.7rem;
}
.nimble-row__stats,
.nimble-row__resources,
.nimble-row__controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.nimble-row__stats {
  color: var(--va-secondary);
  font-size: 0.68rem;
}
.nimble-row__stats b {
  color: var(--va-text-primary);
}
.nimble-row__controls {
  justify-content: flex-end;
}
.nimble-row__resources {
  gap: 0.55rem;
  margin-top: 0.3rem;
}
.nimble-row__conditions {
  display: flex;
  gap: 0.2rem;
  margin-top: 0.25rem;
}
.nimble-row__content {
  border-left: 3px solid var(--va-background-border);
  margin-top: 0.35rem;
  padding-inline: 0.5rem;
  font-size: 0.72rem;
}
.nimble-row__content p {
  margin: 0;
}
.prototype__controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
  color: var(--va-secondary);
  font-size: 0.7rem;
}
@container lab (width < calc(80ch + 400px + 0.75rem)) {
  .surface-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .asset-window,
  .widget-window {
    min-inline-size: 0;
  }
  .asset-window__titlebar {
    align-items: flex-start;
  }
}
</style>

import type { Widget, WidgetNimbleGroup } from '~/models/types';

export type WidgetTarget =
  | { kind: 'markdown' | 'candela-player'; widgetId: string; actorId?: never }
  | { kind: 'nimble-actor'; widgetId: string; actorId: string };

export type WidgetLink = WidgetTarget & { assetId: string };

// Availability is derived, never persisted: a widget or actor may disappear after linking.
export function isWidgetTargetAvailable(target: WidgetTarget, widget: (Widget & Partial<Pick<WidgetNimbleGroup, 'actors'>>) | null | undefined) {
  if (!widget || widget.trashed || widget.id !== target.widgetId) {
    return false;
  }
  if (target.kind === 'nimble-actor') {
    return widget.template === 'nimble-group' && !!widget.actors?.some(actor => actor.id === target.actorId);
  }
  return widget.template === target.kind;
}

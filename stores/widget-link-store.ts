import type { CollectionReference, Unsubscribe } from 'firebase/firestore';
import type { MaybeRefOrGetter } from 'vue';
import type { Widget } from '~/models/types';
import type { WidgetLink, WidgetTarget } from '~/models/WidgetLink';
import { collection, doc, onSnapshot, query, runTransaction, where } from 'firebase/firestore';
import { computed, shallowRef, toValue, watchSyncEffect } from 'vue';
import { TableModes } from '~/models/types';
import { isWidgetTargetAvailable } from '~/models/WidgetLink';
import firestoreDataConverter from '~/utils/firestoreDataConverter';

function checkId(id: string) {
  if (typeof id !== 'string' || !/^[\w-]{1,256}$/.test(id)) {
    throw new Error('Invalid widget link identifier');
  }
  return id;
}

// Both whole-widget templates compete for the same slot. ':' cannot occur in an ID.
function targetKey(target: WidgetTarget) {
  const widgetId = checkId(target.widgetId);
  if (target.kind === 'nimble-actor') {
    return `actor:${widgetId}:${checkId(target.actorId)}`;
  }
  if ((target.kind !== 'markdown' && target.kind !== 'candela-player') || 'actorId' in target) {
    throw new Error('Invalid widget target');
  }
  return `widget:${widgetId}`;
}

export const useWidgetLinkStore = defineStore('widget-link', () => {
  const { $db } = useNuxtApp();
  const user = useUserStore();
  const table = useTableStore();
  const owner = computed(() => table.mode === TableModes.OWN ? user.user?.uid : undefined);
  const links = (uid: string) => collection($db, 'users', uid, 'widgetLinks').withConverter(firestoreDataConverter<WidgetLink>());

  // Call in the consumer's setup scope. Clear old results immediately on owner or input changes.
  function observe<T>(initial: T, subscribe: (ref: CollectionReference<WidgetLink>, next: (value: T) => void, fail: (error: Error) => void) => Unsubscribe) {
    const data = shallowRef<T>(initial);
    const error = shallowRef<Error>();
    watchSyncEffect((cleanup) => {
      data.value = initial;
      error.value = undefined;
      if (owner.value) {
        cleanup(subscribe(links(owner.value), (value) => {
          data.value = value;
        }, (e) => {
          error.value = e;
        }));
      }
    });
    return { data, error };
  }

  function byAsset(assetId: MaybeRefOrGetter<string>) {
    return observe<WidgetLink[]>([], (ref, next, fail) => onSnapshot(
      query(ref, where('assetId', '==', checkId(toValue(assetId)))),
      snapshot => next(snapshot.docs.map(item => item.data())),
      fail,
    ));
  }

  function byTarget(target: MaybeRefOrGetter<WidgetTarget>) {
    return observe<WidgetLink | null>(null, (ref, next, fail) => {
      const input = toValue(target);
      const key = targetKey(input);
      const kind = input.kind;
      return onSnapshot(doc(ref, key), (snapshot) => {
        const link = snapshot.data();
        next(link?.kind === kind ? link : null);
      }, fail);
    });
  }

  // Keep the cross-asset availability index live only while choosing a target.
  function pickerLinks(enabled: () => boolean) {
    return observe<WidgetLink[] | undefined>(undefined, (ref, next, fail) => {
      if (!enabled())
        return () => {};
      return onSnapshot(ref, snapshot => next(snapshot.docs.map(item => item.data())), fail);
    });
  }

  async function create(link: WidgetLink) {
    const uid = owner.value;
    if (!uid) {
      throw new Error('Owner required');
    }
    const ref = doc(links(uid), targetKey(link));
    const { kind, widgetId, assetId } = link;
    checkId(assetId);
    const record: WidgetLink = kind === 'nimble-actor' ? { kind, widgetId, assetId, actorId: link.actorId } : { kind, widgetId, assetId };
    const widgetRef = doc($db, 'users', uid, 'widgets', widgetId).withConverter(firestoreDataConverter<Widget>());
    await runTransaction($db, async (tx) => {
      if ((await tx.get(ref)).exists()) {
        throw new Error(`This ${kind === 'nimble-actor' ? 'actor' : 'widget'} is already linked. Unlink it first or choose another.`);
      }
      const widget = (await tx.get(widgetRef)).data();
      if (widget?.owner !== uid || !isWidgetTargetAvailable(record, widget)) {
        throw new Error('Widget target unavailable');
      }
      tx.set(ref, record);
    });
  }

  async function remove(link: WidgetLink) {
    const uid = owner.value;
    if (!uid) {
      throw new Error('Owner required');
    }
    const ref = doc(links(uid), targetKey(link));
    const { assetId, kind } = link;
    // A stale asset window must not unlink a replacement association.
    return runTransaction($db, async (tx) => {
      const current = (await tx.get(ref)).data();
      if (current?.assetId !== assetId || current.kind !== kind) {
        return false;
      }
      tx.delete(ref);
      return true;
    });
  }

  return { byAsset, byTarget, pickerLinks, create, remove };
});

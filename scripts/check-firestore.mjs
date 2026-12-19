import assert from 'node:assert/strict';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

// Only use a fresh, local emulator. No production config or Admin SDK.
const endpoint = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST ?? '');
assert(endpoint, 'Run via firebase emulators:exec as documented in docs/firestore.md');
const apps = [];
function client(uid) {
  const app = initializeApp({ projectId: 'demo-mirror-table' }, uid ?? 'anonymous');
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, endpoint[1], Number(endpoint[2]), uid ? { mockUserToken: { sub: uid } } : {});
  return db;
}

const denied = request => assert.rejects(request, { code: 'permission-denied' });
setLogLevel('silent');
try {
  const owner = client('alice');
  const viewer = client('bob');
  const anonymous = client();
  const table = 'tables/T';
  const scene = `${table}/scenes/S`;
  const elements = `${scene}/elements`;
  const card = 'users/alice/tables/T';
  const child = { owner: 'alice', tableId: 'T', deleted: false };
  const session = { bob: { sceneId: 'S', enabled: true } };
  await writeBatch(owner)
    .set(doc(owner, table), {
      id: 'T',
      slug: 'abcdef',
      owner: 'alice',
      editors: ['alice'],
      viewers: ['alice', 'bob'],
      session,
    })
    .set(doc(owner, card), { id: 'T', slug: 'abcdef', role: 'owner' })
    .set(doc(owner, `${table}/categories/C`), { ...child, id: 'C' })
    .set(doc(owner, scene), { ...child, id: 'S' })
    .commit();
  await denied(updateDoc(doc(owner, card), { role: 'viewer' }));
  await denied(getDoc(doc(anonymous, table)));
  const tables = query(collection(viewer, 'tables'), where('slug', '==', 'abcdef'), where('viewers', 'array-contains', 'bob'));
  assert.equal((await getDocs(tables)).size, 1);
  assert((await getDoc(doc(viewer, scene))).exists());
  await denied(getDocs(collection(viewer, `${table}/scenes`)));

  const visible = `${elements}/visible`;
  const hidden = `${elements}/hidden`;
  await writeBatch(owner)
    .set(doc(owner, visible), { owner: 'alice', id: 'visible', enabled: true })
    .set(doc(owner, hidden), { owner: 'alice', id: 'hidden', enabled: false })
    .commit();
  await updateDoc(doc(owner, visible), { x: 42 });
  await denied(updateDoc(doc(owner, visible), { owner: 'bob' }));
  await denied(updateDoc(doc(viewer, visible), { x: 0 }));
  const canvas = query(collection(viewer, elements), where('owner', '==', 'alice'), where('enabled', '==', true));
  assert.deepEqual((await getDocs(canvas)).docs.map(snapshot => snapshot.id), ['visible']);
  await denied(getDoc(doc(viewer, hidden)));
  await denied(getDocs(collection(viewer, elements)));
  await updateDoc(doc(owner, table), { 'session.bob.enabled': false });
  await denied(getDocs(canvas));
  await updateDoc(doc(owner, table), { session, viewers: ['alice'] });
  await denied(getDoc(doc(viewer, scene)));
  await deleteDoc(doc(owner, hidden));

  const links = 'users/alice/widgetLinks';
  const widget = doc(owner, 'users/alice/widgets/W');
  const link = doc(owner, links, 'widget:W');
  const data = { kind: 'markdown', widgetId: 'W', assetId: 'file_1' };
  await denied(setDoc(link, data));
  await writeBatch(owner)
    .set(widget, { owner: 'alice', id: 'W', template: 'markdown' })
    .set(link, data)
    .commit();
  await denied(setDoc(doc(owner, links, 'alternate'), data));
  await denied(updateDoc(link, { assetId: 'file_2' }));
  await denied(getDocs(collection(viewer, links)));
  await deleteDoc(widget);
  assert((await getDoc(link)).exists());
  await deleteDoc(link);
  console.log('Firestore rules smoke checks passed.');
} finally {
  await Promise.all(apps.map(app => deleteApp(app)));
}

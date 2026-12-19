import type { Firestore } from 'firebase-admin/firestore';

export async function deleteTable(db: Firestore, id: string, uid: string) {
  const table = db.collection('tables').doc(id);
  const card = (userId: string) => db.collection('users').doc(userId).collection('tables').doc(id);

  await db.runTransaction(async (tx) => {
    const data = (await tx.get(table)).data();
    if (!data)
      throw createError({ statusCode: 404 });

    // Only Admin can create a marker without an owner. Live tables can have
    // arbitrary extra fields, so never trust deletedBy on an owned document.
    if (!('owner' in data) && data.deletedBy === uid)
      return;
    if (data.owner !== uid)
      throw createError({ statusCode: 403 });

    // Reserve the ID and revoke access before the non-atomic recursive deletes.
    // Without an owner, existing rules also reject creation of new children.
    tx.set(table, { deletedBy: uid, viewers: [] });
    tx.update(card(uid), { deleted: true });
    for (const viewer of new Set(data.viewers)) {
      if (typeof viewer === 'string' && viewer && viewer !== uid && !viewer.includes('/'))
        tx.delete(card(viewer));
    }
  });

  // Keep the owner's card available for retries until both trees are gone.
  await db.recursiveDelete(table.collection('scenes'));
  await db.recursiveDelete(table.collection('categories'));
  await card(uid).delete();
}

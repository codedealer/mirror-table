import { getFirestore } from 'firebase-admin/firestore';
import { deleteTable } from '~/server/lib/delete-table';
import { getFirebaseApp } from '~/server/lib/firebase-admin';

export default defineEventHandler(async (event) => {
  const uid = event.context.auth?.uid;
  if (!uid)
    throw createError({ statusCode: 401 });

  const id = getRouterParam(event, 'id');
  if (!id || !/^[\w-]{1,256}$/.test(id))
    throw createError({ statusCode: 400, statusMessage: 'Invalid table ID' });

  await deleteTable(getFirestore(getFirebaseApp()), id, uid);
  return { deleted: true };
});

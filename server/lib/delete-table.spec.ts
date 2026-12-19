import type { Firestore } from 'firebase-admin/firestore';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteTable } from './delete-table';

function fixture(data?: Record<string, unknown>) {
  vi.stubGlobal('createError', (error: unknown) => error);
  const removed: string[] = [];
  const ref = (path: string) => ({
    path,
    collection: (name: string) => ref(`${path}/${name}`),
    doc: (id: string) => ref(`${path}/${id}`),
    delete: () => removed.push(path),
  });
  const tx = {
    get: () => ({ data: () => data }),
    set: vi.fn((_: unknown, marker: Record<string, unknown>) => { data = marker; }),
    update: vi.fn(),
    delete: ({ path }: { path: string }) => removed.push(path),
  };
  const recursiveDelete = vi.fn(async ({ path }: { path: string }) => {
    removed.push(path);
  });
  const db = {
    collection: ref,
    runTransaction: (run: (transaction: typeof tx) => Promise<void>) => run(tx),
    recursiveDelete,
  } as unknown as Firestore;
  return { db, tx, removed, recursiveDelete };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('requires the real table owner, even if a live table has a deletedBy field', async () => {
  const { db, tx, removed } = fixture({ owner: 'owner', viewers: ['viewer'], deletedBy: 'viewer' });
  await expect(deleteTable(db, 'one', 'viewer')).rejects.toMatchObject({ statusCode: 403 });
  expect(tx.set).not.toHaveBeenCalled();
  expect(removed).toEqual([]);
  await expect(deleteTable(fixture().db, 'missing', 'owner')).rejects.toMatchObject({ statusCode: 404 });
});

it('revokes access, removes current viewer cards, then cleans both trees before the owner card', async () => {
  const { db, tx, removed } = fixture({ owner: 'a', viewers: ['a', 'b', 'b', 'invalid/path'] });
  await deleteTable(db, 'one', 'a');
  expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ path: 'tables/one' }), { deletedBy: 'a', viewers: [] });
  expect(tx.update).toHaveBeenCalledWith(expect.objectContaining({ path: 'users/a/tables/one' }), { deleted: true });
  expect(removed).toEqual(['users/b/tables/one', 'tables/one/scenes', 'tables/one/categories', 'users/a/tables/one']);
});

it('keeps the owner card on partial failure and only permits that owner to retry', async () => {
  const { db, recursiveDelete, removed } = fixture({ owner: 'a', viewers: ['a'] });
  recursiveDelete.mockRejectedValueOnce(new Error('interrupted'));
  await expect(deleteTable(db, 'one', 'a')).rejects.toThrow('interrupted');
  await expect(deleteTable(db, 'one', 'b')).rejects.toMatchObject({ statusCode: 403 });
  expect(removed).toEqual([]);
  await deleteTable(db, 'one', 'a');
  expect(removed).toEqual(['tables/one/scenes', 'tables/one/categories', 'users/a/tables/one']);
});

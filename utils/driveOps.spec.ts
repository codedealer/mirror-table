import type { RawMediaObject } from '~/models/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convertToBlob } from '~/utils/driveOps';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('convertToBlob', () => {
  it('preserves binary bytes and the media type', async () => {
    const bytes = [0, 0x7F, 0x80, 0xFF];
    const data = String.fromCharCode(...bytes);
    const media = {
      id: 'image',
      data,
      mimeType: 'image/png',
    } as RawMediaObject;

    const blob = await convertToBlob(media);

    expect(blob.type).toBe('image/png');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual(bytes);
  });

  it('yields between chunks when converting a large media payload', async () => {
    const yieldToMain = vi.fn(async () => {});
    vi.stubGlobal('scheduler', { yield: yieldToMain });
    const media = {
      id: 'large-image',
      data: 'a'.repeat(1024 * 1024 + 1),
      mimeType: 'image/jpeg',
    } as RawMediaObject;

    const blob = await convertToBlob(media);

    expect(blob.size).toBe(media.data.length);
    expect(yieldToMain).toHaveBeenCalledOnce();
  });
});

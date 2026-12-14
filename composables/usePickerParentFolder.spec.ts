import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePickerParentFolder } from './usePickerParentFolder';

const driveOps = vi.hoisted(() => ({
  createFolder: vi.fn(),
  folderExists: vi.fn(),
  shareFolder: vi.fn(),
}));

vi.mock('~/utils/driveOps', () => driveOps);

describe('workspace folder creation', () => {
  beforeEach(() => {
    driveOps.createFolder.mockReset().mockResolvedValue('workspace-id');
    driveOps.folderExists.mockReset();
    driveOps.shareFolder.mockReset().mockResolvedValue(undefined);
  });

  it('creates and shares only the workspace folder', async () => {
    const { createWorkspaceFolder } = usePickerParentFolder();

    await expect(createWorkspaceFolder('Mirror Table')).resolves.toBe('workspace-id');

    expect(driveOps.createFolder).toHaveBeenCalledExactlyOnceWith('Mirror Table');
    expect(driveOps.shareFolder).toHaveBeenCalledExactlyOnceWith('workspace-id');
  });
});

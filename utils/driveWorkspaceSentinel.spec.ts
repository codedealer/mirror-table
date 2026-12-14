import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import driveWorkspaceSentinel from './driveWorkspaceSentinel';

const parentFolder = vi.hoisted(() => ({
  checkWorkspaceFolder: vi.fn(),
  createWorkspaceFolder: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});
describe('drive workspace sentinel', () => {
  const userStore = {
    isAuthenticated: true,
    profile: { settings: { driveFolderId: '' } },
    updateProfileSettings: vi.fn(),
  };
  const driveStore = {
    isReady: true,
    promptToCreateParentFolder: vi.fn(),
  };

  beforeEach(() => {
    parentFolder.checkWorkspaceFolder.mockReset().mockRejectedValue(
      Object.assign(new Error('Invalid parent folder'), { code: 'drive_invalid_parent_folder' }),
    );
    parentFolder.createWorkspaceFolder.mockReset().mockResolvedValue('workspace-id');
    userStore.updateProfileSettings.mockReset().mockResolvedValue(undefined);
    driveStore.promptToCreateParentFolder.mockReset().mockResolvedValue('Mirror Table');
    vi.stubGlobal('useUserStore', () => userStore);
    vi.stubGlobal('useDriveStore', () => driveStore);

    vi.stubGlobal('usePickerParentFolder', () => parentFolder);
  });

  it('persists and returns the new workspace ID without a legacy search folder', async () => {
    await expect(driveWorkspaceSentinel()).resolves.toBe('workspace-id');

    expect(parentFolder.createWorkspaceFolder).toHaveBeenCalledExactlyOnceWith('Mirror Table');
    expect(userStore.updateProfileSettings).toHaveBeenCalledExactlyOnceWith({ driveFolderId: 'workspace-id' });
  });
});

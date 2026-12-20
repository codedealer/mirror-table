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

  it('does not open a provisioning prompt if the choice was superseded during validation', async () => {
    const check = Promise.withResolvers<void>();
    parentFolder.checkWorkspaceFolder.mockReturnValueOnce(check.promise);
    let current = true;
    const pending = driveWorkspaceSentinel({ isCurrent: () => current });
    current = false;
    check.reject(Object.assign(new Error('Invalid parent folder'), { code: 'drive_invalid_parent_folder' }));

    await expect(pending).resolves.toBeUndefined();
    expect(driveStore.promptToCreateParentFolder).not.toHaveBeenCalled();
    expect(userStore.updateProfileSettings).not.toHaveBeenCalled();
  });

  it('does not persist a provisioned workspace if the choice was superseded during creation', async () => {
    const creation = Promise.withResolvers<string>();
    const creating = Promise.withResolvers<void>();
    parentFolder.createWorkspaceFolder.mockImplementationOnce(() => {
      creating.resolve();
      return creation.promise;
    });
    let current = true;
    const pending = driveWorkspaceSentinel({ isCurrent: () => current });
    await creating.promise;
    current = false;
    creation.resolve('workspace-id');

    await expect(pending).resolves.toBeUndefined();
    expect(userStore.updateProfileSettings).not.toHaveBeenCalled();
  });
});

import { isDriveInvalidParentFolderError } from '~/models/types';

/**
 * Check that the workspace folder is set and valid before committing
 * any operations to Google Drive. Returns the current or newly created root ID.
 */
const driveWorkspaceSentinel = async ({ isCurrent = () => true }: { isCurrent?: () => boolean } = {}) => {
  const userStore = useUserStore();
  const driveStore = useDriveStore();

  if (
    !driveStore.isReady
    || !userStore.isAuthenticated
    || !userStore.profile
  ) {
    throw new Error('Calling Drive API when the API is not ready or user is not authenticated');
  }

  const {
    checkWorkspaceFolder,
    createWorkspaceFolder,
  } = usePickerParentFolder();

  let workspaceFolderId = userStore.profile.settings.driveFolderId;

  try {
    await checkWorkspaceFolder(workspaceFolderId);
  } catch (e) {
    if (!isDriveInvalidParentFolderError(e)) {
      throw e;
    }

    if (!isCurrent()) {
      return;
    }
    // show prompt to create workspace folder
    try {
      const newFolderName = await driveStore.promptToCreateParentFolder() as string;
      if (!isCurrent()) {
        return;
      }
      workspaceFolderId = await createWorkspaceFolder(newFolderName);
    } catch (e) {
      if (typeof e === 'string') {
        // chose the root folder
        workspaceFolderId = e;
      } else {
        throw e;
      }
    }

    if (!isCurrent()) {
      return;
    }
    await userStore.updateProfileSettings({ driveFolderId: workspaceFolderId });
  }

  return workspaceFolderId;
};

export default driveWorkspaceSentinel;

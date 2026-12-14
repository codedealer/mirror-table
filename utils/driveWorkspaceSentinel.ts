import { isDriveInvalidParentFolderError } from '~/models/types';

/**
 * Check that the workspace folder is set and valid before committing
 * any operations to Google Drive. Returns the current or newly created root ID.
 */
const driveWorkspaceSentinel = async () => {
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

    // show prompt to create workspace folder
    try {
      const newFolderName = await driveStore.promptToCreateParentFolder() as string;
      workspaceFolderId = await createWorkspaceFolder(newFolderName);
    } catch (e) {
      if (typeof e === 'string') {
        // chose the root folder
        workspaceFolderId = e;
      } else {
        throw e;
      }
    }

    await userStore.updateProfileSettings({ driveFolderId: workspaceFolderId });
  }

  return workspaceFolderId;
};

export default driveWorkspaceSentinel;

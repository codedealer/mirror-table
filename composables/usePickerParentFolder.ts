import type { DriveInvalidParentFolderError } from '~/models/types';
import { createFolder, folderExists, shareFolder } from '~/utils/driveOps';

// check the workspace only once per session
let checkedWorkspaceFolder = false;

const checkWorkspaceFolder = async (parentId: string) => {
  const err = new Error('Invalid parent folder') as DriveInvalidParentFolderError;
  err.code = 'drive_invalid_parent_folder';

  // parent cannot be empty
  if (!parentId) {
    throw err;
  }

  if (checkedWorkspaceFolder) {
    return;
  }

  const config = useRuntimeConfig();
  // do not check root folder
  if (parentId === config.public.rootFolder) {
    checkedWorkspaceFolder = true;
    return;
  }

  // check if the folder exists
  if (!(await folderExists(parentId))) {
    throw err;
  }

  checkedWorkspaceFolder = true;
};

const createWorkspaceFolder = async (name: string) => {
  const workspaceId = await createFolder(name);

  // share folder with anyone with link
  await shareFolder(workspaceId);

  return workspaceId;
};

export const usePickerParentFolder = () => {
  return {
    checkWorkspaceFolder,
    createWorkspaceFolder,
  };
};

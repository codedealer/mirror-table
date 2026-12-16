import type { ContextAction } from '~/models/types';

interface DriveSearchShortcutOptions {
  isOpen: () => boolean;
  getActiveActions: () => ContextAction[] | undefined;
}

/** Registers modal-owned digit shortcuts in capture phase, ahead of global bubble handlers. */
export const registerDriveSearchActionShortcuts = (
  target: Window,
  options: DriveSearchShortcutOptions,
) => {
  const handleKeydown = (event: KeyboardEvent) => {
    if (!options.isOpen() || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const match = /^Digit([1-9])$/.exec(event.code);
    if (!match) {
      return;
    }
    const actions = options.getActiveActions();
    if (!actions) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    const action = actions.filter(item => item.pinned)[Number(match[1]) - 1];
    if (action && !action.disabled) {
      void action.action();
    }
  };

  target.addEventListener('keydown', handleKeydown, { capture: true });
  return () => target.removeEventListener('keydown', handleKeydown, { capture: true });
};

import type { ContextAction } from '~/models/types';
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { registerDriveSearchActionShortcuts } from './drive-search-action-shortcuts';

const makeAction = (action: () => void): ContextAction => ({
  id: 'add',
  label: 'Add',
  action,
  disabled: false,
  pinned: true,
  alwaysVisible: true,
});

describe('drive search action keyboard shortcuts', () => {
  it('dispatches the active action before global shortcuts when an action control is focused', () => {
    const action = vi.fn();
    const globalWindowToggle = vi.fn();
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    const removeListener = registerDriveSearchActionShortcuts(window, {
      isOpen: () => true,
      getActiveActions: () => [makeAction(action)],
    });
    window.addEventListener('keydown', globalWindowToggle);

    const event = new KeyboardEvent('keydown', {
      altKey: true,
      bubbles: true,
      cancelable: true,
      code: 'Digit1',
      key: '1',
    });
    button.dispatchEvent(event);

    expect(action).toHaveBeenCalledOnce();
    expect(globalWindowToggle).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);

    removeListener();
    window.removeEventListener('keydown', globalWindowToggle);
    button.remove();
  });

  it('does not dispatch when the modal is closed or the action is disabled', () => {
    const action = vi.fn();
    const disabledAction = { ...makeAction(action), disabled: true };
    const removeListener = registerDriveSearchActionShortcuts(window, {
      isOpen: () => false,
      getActiveActions: () => [makeAction(action)],
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'Digit1' }));
    expect(action).not.toHaveBeenCalled();

    removeListener();
    const removeDisabledListener = registerDriveSearchActionShortcuts(window, {
      isOpen: () => true,
      getActiveActions: () => [disabledAction],
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'Digit1' }));
    expect(action).not.toHaveBeenCalled();
    removeDisabledListener();
  });
});

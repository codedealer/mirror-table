# Mirror Table UI

## Design priorities

Design for Owner mode first. The Scene stage occupies most of the screen, so keep surrounding controls compact. Prioritize the information owners need most and preserve a clear visual hierarchy. Use the dev-prototype lab to experiment with layouts.

Prefer Vuestic components over plain HTML. Build a custom component only when Vuestic’s customization options cannot meet the need.

## Dialogs and notifications

Use Vuestic components for dialogs and notifications. For small edits such as renaming a saved macro, prefer inline Vuestic controls over a modal. Never use native `alert()`, `confirm()`, or `prompt()`, or suppress ESLint’s `no-alert` rule.

## Keyboard shortcuts

Hotkeys must work regardless of keyboard layout. Use `KeyboardEvent.code` for physical shortcuts, following the existing hotkey handlers.

## Typography

At `0.875rem` (14px) and below, use `font-weight: 400` for UI text, including section headings and list item titles. Semibold and bold strokes make small letters harder to distinguish. Use size, spacing, and contrast to establish hierarchy instead.

## Buttons

Choose the action’s role first, then reduce its visual weight as space gets tighter. Use `VaButton` and the presets in [vuestic.config.ts](vuestic.config.ts). **`preset="primary"` is not `color="primary"`.** The preset gives a dark fill with a light label. The raw color is bright pink: reserve it for a border, a naked icon, or a state accent, never a solid button background.

| Context | Preset | Example |
| --- | --- | --- |
| Main page action, usually medium or large | `primary` — solid `primary-dark` | Create table |
| Supporting action that needs a visible surface | `secondary` — `secondary-dark` on a 10% tint | Dashboard Sign Out |
| Compact labeled action that needs a boundary | `outlined` — transparent with a bright border | Create in a dialog |
| Quiet action, repeated row control, or small icon | `plain` — naked, no border or fill | Cancel, edit, close |

- Use at most one solid primary per action area. In popups and dense Owner panels, prefer outlined or plain buttons, even for the main action.
- **Confirm / cancel:** use `preset="outlined"` for the positive action (Apply, Save, Yes) and `preset="plain" color="secondary-dark"` for Cancel or No. Keep independent actions such as Reset separate and use `preset="secondary"`. Destructive confirmations retain their danger styling.
- **Icon-only:** use `preset="plain"` at small sizes. If a larger standalone icon needs a surface, use `primary` or `secondary`, not `outlined`. An icon beside a visible label follows the label rules. Give icon-only buttons an accessible name and a tooltip or title.
- Use explicit presets in templates. A bare button defaults to primary as a contrast safeguard, not a recommendation. `color` overrides the preset; keep overrides for meaningful states such as danger or selection. Check inherited group styles too.
- Check normal, hover, pressed, selected and keyboard-focus states on the actual surface. Aim for at least 4.5:1 for normal labels and 3:1 for icons and essential boundaries. Keep focus visible and distinguish selection by more than color alone.

```vue
<VaButton preset="primary" icon="add">Create table</VaButton>
<VaButton preset="secondary" icon="logout">Sign Out</VaButton>
<VaButton preset="outlined" size="small">Apply</VaButton>
<VaButton preset="plain" size="small" icon="edit" aria-label="Edit actor" title="Edit actor" />
```

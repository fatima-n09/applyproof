import type { PageSelection } from './schema';

/**
 * Runs inside the page through scripting.executeScript. It is serialized, so it must
 * not reference anything outside its own body.
 */
export function readPageSelection(): PageSelection {
  const nonTextInputs = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'];
  const editableSelector = 'input, textarea, select, [contenteditable]:not([contenteditable="false" i])';

  let focused: Element | null = document.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;

  const isTextEntry =
    focused !== null &&
    focused.matches(editableSelector) &&
    !(focused instanceof HTMLInputElement && nonTextInputs.includes(focused.type));
  const inEditableRegion = (node: Node | null): boolean => {
    const element = node instanceof Element ? node : node?.parentElement;
    return Boolean(element?.closest(editableSelector));
  };

  const selection = window.getSelection();
  let touchesEditable = isTextEntry || document.designMode === 'on';

  if (selection && !selection.isCollapsed) {
    touchesEditable ||= inEditableRegion(selection.anchorNode) || inEditableRegion(selection.focusNode);
    for (let i = 0; i < selection.rangeCount; i += 1) {
      const range = selection.getRangeAt(i);
      // A selection can span a whole editable block that sits between its endpoints.
      touchesEditable ||= Array.from(document.querySelectorAll('[contenteditable]:not([contenteditable="false" i])')).some(
        (element) => range.intersectsNode(element),
      );
    }
  }

  // Do not even read the text when an editable field is involved.
  if (touchesEditable) return { kind: 'editable' };

  return { kind: 'selection', text: selection?.toString() ?? '', url: location.href, title: document.title };
}

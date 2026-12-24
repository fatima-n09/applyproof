import type { PageSelection } from './schema';

/**
 * Runs inside the page through scripting.executeScript. It is serialized, so it must
 * not reference anything outside its own body.
 */
export function readPageSelection(): PageSelection {
  const nonTextInputs = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'];
  const editableSelector = 'input, textarea, select, [contenteditable]:not([contenteditable="false" i])';

  let focused: Element | null = document.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;

  const isEditable = (element: Element): boolean =>
    element.matches(editableSelector) && !(element instanceof HTMLInputElement && nonTextInputs.includes(element.type));
  const isTextEntry = focused !== null && isEditable(focused);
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
      // A selection can span a whole field or editable block that sits between its endpoints.
      touchesEditable ||= Array.from(document.querySelectorAll(editableSelector)).some(
        (element) => isEditable(element) && range.intersectsNode(element),
      );
    }
  }

  // Do not even read the text when an editable field is involved.
  if (touchesEditable) return { kind: 'editable' };

  return { kind: 'selection', text: selection?.toString() ?? '', url: location.href, title: document.title };
}

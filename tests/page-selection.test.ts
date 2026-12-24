// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readPageSelection } from '../lib/page-selection';

function select(start: string, end = start) {
  const range = document.createRange();
  range.setStart(document.querySelector(start)!.firstChild!, 0);
  const last = document.querySelector(end)!.firstChild!;
  range.setEnd(last, last.textContent!.length);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

beforeEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  window.getSelection()!.removeAllRanges();
  document.body.innerHTML = '';
});

describe('readPageSelection', () => {
  it('returns selected page text with title and URL', () => {
    document.title = 'Awards';
    document.body.innerHTML = '<p id="a">Deadline is 1 March.</p>';
    select('#a');
    expect(readPageSelection()).toEqual({ kind: 'selection', text: 'Deadline is 1 March.', url: location.href, title: 'Awards' });
  });

  it.each(['<input id="f" value="secret">', '<input id="f" type="password" value="secret">', '<textarea id="f">secret</textarea>'])(
    'refuses a focused field: %s',
    (html) => {
      document.body.innerHTML = html;
      document.querySelector<HTMLElement>('#f')!.focus();
      expect(readPageSelection()).toEqual({ kind: 'editable' });
    },
  );

  it('refuses text inside an editable region', () => {
    document.body.innerHTML = '<div contenteditable="true"><p id="a">draft essay</p></div>';
    select('#a');
    expect(readPageSelection()).toEqual({ kind: 'editable' });
  });

  it('refuses a selection that spans an editable region', () => {
    document.body.innerHTML = '<p id="a">before</p><div contenteditable>private</div><p id="b">after</p>';
    select('#a', '#b');
    expect(readPageSelection()).toEqual({ kind: 'editable' });
  });

  it.each([
    '<textarea>private</textarea>',
    '<select><option>private</option></select>',
    '<input value="private">',
    '<form><div><textarea></textarea></div></form>',
  ])('refuses a selection that spans a form control: %s', (field) => {
    document.body.innerHTML = `<p id="a">before</p>${field}<p id="b">after</p>`;
    select('#a', '#b');
    expect(readPageSelection()).toEqual({ kind: 'editable' });
  });

  it.each(['<input type="checkbox">', '<input type="hidden" value="token">', '<button>Apply</button>'])(
    'allows a selection that spans a non-text control: %s',
    (control) => {
      document.body.innerHTML = `<p id="a">before</p>${control}<p id="b">after</p>`;
      select('#a', '#b');
      expect(readPageSelection().kind).toBe('selection');
    },
  );

  it('allows page text next to a form control', () => {
    document.body.innerHTML = '<p id="a">Requirement</p><textarea>private</textarea>';
    select('#a');
    expect(readPageSelection()).toMatchObject({ kind: 'selection', text: 'Requirement' });
  });

  it('allows page text when a button has focus', () => {
    document.body.innerHTML = '<p id="a">Requirement</p><input id="f" type="submit">';
    select('#a');
    document.querySelector<HTMLElement>('#f')!.focus();
    expect(readPageSelection().kind).toBe('selection');
  });
});

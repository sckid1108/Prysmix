// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fillFrame } from '../../src/frontend/documents/frame';

describe('fillFrame', () => {
  it('shows a page of very many elements side by side, in order, and then another in its place', () => {
    const view = document.implementation.createHTMLDocument('');
    const page = document.implementation.createHTMLDocument('');
    const count = 150_000;
    for (let i = 0; i < count; i++) page.body.append(page.createTextNode(String(i % 10)));
    fillFrame(view, page.documentElement, []);
    expect(view.body.childNodes.length).toBe(count);
    expect(view.body.textContent.slice(-12)).toBe('890123456789');

    const next = document.implementation.createHTMLDocument('');
    next.body.innerHTML = '<p>Next</p>';
    fillFrame(view, next.documentElement, ['p { color: red }']);
    expect(view.body.innerHTML).toBe('<p>Next</p>');
    expect(view.head.querySelectorAll('style')).toHaveLength(1);
  });
});

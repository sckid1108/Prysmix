import { describe, expect, it } from 'vitest';
import { paperOf } from '../../src/frontend/office/word-parts';

describe('the paper of a Word file', () => {
  it('has the size and margins of its last section, in points', () => {
    const xml = '<w:sectPr><w:pgSz w:w="1" w:h="1"/></w:sectPr><w:sectPr><w:pgSz w:h="16838" w:w="11906"/><w:pgMar w:left="1134" w:right="567" w:top="-1440" w:bottom="720"/></w:sectPr>';
    expect(paperOf(xml)).toEqual({ width: 595.3, height: 841.9, left: 56.7, right: 28.35, top: 72, bottom: 36 });
  });
  it('is Letter with inch margins where the file says nothing', () => {
    expect(paperOf('<w:body/>')).toEqual({ width: 612, height: 792, left: 72, right: 72, top: 72, bottom: 72 });
  });
});

import { describe, expect, it } from 'vitest';
import { baseName, dirname, joinPath } from '../../src/shared/paths';

describe('baseName', () => {
  it('returns the file name from Windows and Linux paths', () => {
    expect(baseName('C:\\Users\\ana\\pic.png')).toBe('pic.png');
    expect(baseName('/home/ana/pic.png')).toBe('pic.png');
    expect(baseName('pic.png')).toBe('pic.png');
  });
});

describe('dirname', () => {
  it('keeps the path\'s own separators', () => {
    expect(dirname('C:\\Users\\ana\\pic.png')).toBe('C:\\Users\\ana');
    expect(dirname('/home/ana/pic.png')).toBe('/home/ana');
  });

  it('returns the root for a file at the root', () => {
    expect(dirname('/pic.png')).toBe('/');
  });

  it('keeps the separator of a drive root', () => {
    expect(dirname('C:\\pic.png')).toBe('C:\\');
    expect(dirname('d:/pic.png')).toBe('d:/');
    expect(joinPath(dirname('C:\\pic.png'), 'next.png')).toBe('C:\\next.png');
  });
});

describe('joinPath', () => {
  it('uses the folder\'s separator', () => {
    expect(joinPath('C:\\Users\\ana', 'b.png')).toBe('C:\\Users\\ana\\b.png');
    expect(joinPath('/home/ana', 'b.png')).toBe('/home/ana/b.png');
  });

  it('does not double a trailing separator', () => {
    expect(joinPath('/', 'b.png')).toBe('/b.png');
    expect(joinPath('D:\\', 'b.png')).toBe('D:\\b.png');
  });
});

import { describe, expect, it } from 'vitest';
import { baseName, dirname, fileUrl, joinPath } from '../../src/shared/paths';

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

describe('fileUrl', () => {
  it('builds file URLs for Windows and Linux paths, encoding spaces', () => {
    expect(fileUrl('C:\\My Pictures\\a b.png')).toBe('file:///C:/My%20Pictures/a%20b.png');
    expect(fileUrl('/home/ana/a b.png')).toBe('file:///home/ana/a%20b.png');
  });

  it('encodes # and ? in names, so they stay part of the path', () => {
    expect(fileUrl('C:\\Pics #2\\photo #1.png')).toBe('file:///C:/Pics%20%232/photo%20%231.png');
    expect(fileUrl('/home/ana/what?.png')).toBe('file:///home/ana/what%3F.png');
    expect(new URL(fileUrl('/home/ana/a#b?.png')).pathname).toBe('/home/ana/a%23b%3F.png');
  });

  it('puts the server of a network path in the URL host', () => {
    expect(fileUrl('\\\\nas\\My Share\\a b.png')).toBe('file://nas/My%20Share/a%20b.png');
    expect(new URL(fileUrl('\\\\nas\\pics\\a.png')).host).toBe('nas');
  });

  it('keeps a backslash in a Linux file name as part of the name', () => {
    expect(fileUrl('/home/ana/a\\b.png')).toBe('file:///home/ana/a%5Cb.png');
  });

  it('encodes a colon in a Linux path', () => {
    expect(fileUrl('/home/ana/c:/a.png')).toBe('file:///home/ana/c%3A/a.png');
  });

  it('encodes % and leaves the drive letter alone', () => {
    expect(fileUrl('D:\\100%.png')).toBe('file:///D:/100%25.png');
  });
});

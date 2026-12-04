import { describe, expect, it } from 'vitest';
import { resolveSibling } from '../../src/shared/siblings';

const WIN = 'C:\\Models\\car\\car.obj';
const POSIX = '/home/ana/car/car.obj';

const file = (path: string): { kind: 'file'; path: string } => ({ kind: 'file', path });

describe('resolveSibling: references inside the model\'s folder', () => {
  it('joins a name to the model\'s folder, with the model\'s own separators', () => {
    expect(resolveSibling(WIN, 'car.mtl')).toEqual(file('C:\\Models\\car\\car.mtl'));
    expect(resolveSibling(POSIX, 'car.mtl')).toEqual(file('/home/ana/car/car.mtl'));
  });

  it('reads from sub-folders, with either slash in the reference', () => {
    expect(resolveSibling(WIN, 'tex/body/paint.png')).toEqual(file('C:\\Models\\car\\tex\\body\\paint.png'));
    expect(resolveSibling(WIN, 'tex\\body\\paint.png')).toEqual(file('C:\\Models\\car\\tex\\body\\paint.png'));
    expect(resolveSibling(POSIX, 'tex\\body/paint.png')).toEqual(file('/home/ana/car/tex/body/paint.png'));
  });

  it('drops `.` segments and doubled separators', () => {
    expect(resolveSibling(POSIX, './tex//paint.png')).toEqual(file('/home/ana/car/tex/paint.png'));
    expect(resolveSibling(POSIX, 'tex/./paint.png')).toEqual(file('/home/ana/car/tex/paint.png'));
  });

  it('allows a/../b, which stays inside', () => {
    expect(resolveSibling(POSIX, 'a/../b.png')).toEqual(file('/home/ana/car/b.png'));
    expect(resolveSibling(WIN, 'a\\..\\b.png')).toEqual(file('C:\\Models\\car\\b.png'));
    expect(resolveSibling(POSIX, 'a/b/../../c/d.png')).toEqual(file('/home/ana/car/c/d.png'));
    expect(resolveSibling(POSIX, 'a/b/../c.png')).toEqual(file('/home/ana/car/a/c.png'));
  });

  it('decodes %20-style escapes, and keeps what they decode to as part of a name', () => {
    expect(resolveSibling(POSIX, 'my%20tex%281%29.png')).toEqual(file('/home/ana/car/my tex(1).png'));
    expect(resolveSibling(POSIX, 'tex%20dir/caf%C3%A9.png')).toEqual(file('/home/ana/car/tex dir/café.png'));
    expect(resolveSibling(POSIX, 'a%23b.png')).toEqual(file('/home/ana/car/a#b.png'));
  });

  it('allows an encoded `..` that stays inside, and an encoded slash in a name', () => {
    expect(resolveSibling(POSIX, 'a/%2e%2e/b.png')).toEqual(file('/home/ana/car/b.png'));
    expect(resolveSibling(POSIX, 'tex%2Fpaint.png')).toEqual(file('/home/ana/car/tex/paint.png'));
  });

  it('reads a double-encoded name as one name, as a loader that decodes once does', () => {
    expect(resolveSibling(POSIX, '%252e%252e/x.png')).toEqual(file('/home/ana/car/%2e%2e/x.png'));
  });

  it('keeps dots and spaces inside a name', () => {
    expect(resolveSibling(POSIX, 'car v2.1 final.mtl')).toEqual(file('/home/ana/car/car v2.1 final.mtl'));
    expect(resolveSibling(POSIX, '.hidden.png')).toEqual(file('/home/ana/car/.hidden.png'));
  });

  it('works for a model at a drive root or the root of a POSIX disk', () => {
    expect(resolveSibling('C:\\car.obj', 'car.mtl')).toEqual(file('C:\\car.mtl'));
    expect(resolveSibling('/car.obj', 'car.mtl')).toEqual(file('/car.mtl'));
  });
});

describe('resolveSibling: references to skip', () => {
  it.each([
    ['../x.png', '`..` out of the folder'],
    ['..\\x.png', '`..` out of the folder, backslash'],
    ['a/../../x.png', 'one `..` too many'],
    ['a/../..', 'up and out, to nothing'],
    ['tex/../../../etc/passwd', 'well outside'],
    ['./../x.png', '`.` then `..`'],
    ['%2e%2e/x.png', 'an encoded `..`'],
    ['%2E%2E%2Fx.png', 'an encoded `../`'],
    ['..%2fx.png', '`..` with an encoded slash'],
    ['..%5cx.png', '`..` with an encoded backslash'],
    ['a/%2e%2e/%2e%2e/x.png', 'an encoded `..` too many'],
    ['.. /x.png', '`.. `, which Windows reads as `..`'],
    ['.../x.png', 'dots only'],
    ['/etc/passwd', 'an absolute POSIX path'],
    ['\\Windows\\win.ini', 'a path from the drive root'],
    ['\\\\server\\share\\a.png', 'a UNC path'],
    ['//server/share/a.png', 'a UNC path, forward slashes'],
    ['%2fetc%2fpasswd', 'an encoded absolute path'],
    ['%5c%5cserver%5cshare', 'an encoded UNC path'],
    ['C:\\Windows\\win.ini', 'a drive path'],
    ['c:/Windows/win.ini', 'a drive path, forward slashes'],
    ['C:win.ini', 'a drive-relative path'],
    ['C%3A%5CWindows', 'an encoded drive path'],
    ['http://example.com/a.png', 'http:'],
    ['https://example.com/a.png', 'https:'],
    ['HTTPS://example.com/a.png', 'https: in capitals'],
    ['http%3A//example.com/a.png', 'an encoded http:'],
    ['//example.com/a.png', 'a protocol-relative URL'],
    ['file:///etc/passwd', 'file:'],
    ['ftp://example.com/a.png', 'ftp:'],
    ['blob:https://example.com/1234', 'blob:'],
    ['javascript:alert(1)', 'javascript:'],
    [' https://example.com/a.png', 'a leading space before https:'],
    ['car.mtl:stream', 'a Windows data stream'],
    ['a\u0000.png', 'a NUL character'],
    ['a%00.png', 'an encoded NUL'],
    ['a\nb.png', 'a newline'],
    ['what?.png', 'a `?`'],
    ['100%.png', 'a bad % escape'],
    ['%E0%A4%A.png', 'a broken UTF-8 escape'],
    ['', 'nothing'],
    ['.', 'the folder itself'],
    ['./', 'the folder itself, with a slash'],
    ['a/..', 'the folder itself, by `a/..`'],
  ])('skips %j (%s)', (ref) => {
    expect(resolveSibling(WIN, ref)).toBeNull();
    expect(resolveSibling(POSIX, ref)).toBeNull();
  });
});

describe('resolveSibling: data URIs', () => {
  it.each([
    'data:image/png;base64,iVBORw0KGgo=',
    'data:application/octet-stream;base64,AAABAAIA',
    'DATA:text/plain,hi',
    'data:text/plain,../../x',
    ' data:image/png;base64,AAAA',
  ])('marks %j to be used in place', (ref) => {
    expect(resolveSibling(WIN, ref)).toEqual({ kind: 'inline' });
    expect(resolveSibling(POSIX, ref)).toEqual({ kind: 'inline' });
  });

  it('does not take a file that only starts with "data" for a data URI', () => {
    expect(resolveSibling(POSIX, 'data/tex.png')).toEqual(file('/home/ana/car/data/tex.png'));
    expect(resolveSibling(POSIX, 'database.mtl')).toEqual(file('/home/ana/car/database.mtl'));
  });
});

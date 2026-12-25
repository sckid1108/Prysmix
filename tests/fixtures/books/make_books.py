"""Generate the comic and e-book fixtures in this folder, and the ImageMagick ones made by ImageMagick itself.

    python tests/fixtures/books/make_books.py

Everything is original: the pages are drawn with Pillow and the text is written here. Needs Python 3.11+,
Pillow, RAR 7 (`rar`), 7-Zip (`7z`), ImageMagick (`convert`) and Calibre (`ebook-convert`) on PATH.
"""

from __future__ import annotations

import io
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
MAGICK = HERE.parent / 'images' / 'magick'
STAMP = (2026, 12, 25, 0, 0, 0)


def run(*args: str, cwd: Path | None = None) -> None:
    subprocess.run(args, check=True, capture_output=True, cwd=cwd)


def png(img: Image.Image) -> bytes:
    out = io.BytesIO()
    img.save(out, 'PNG')
    return out.getvalue()


# ---------------------------------------------------------------- comics

PAGE_COLOURS = {1: (200, 60, 60), 2: (60, 160, 80), 10: (60, 90, 200)}


def comic_page(number: int) -> bytes:
    """A 300x450 page: a flat colour of its own, with its number in the middle."""
    img = Image.new('RGB', (300, 450), PAGE_COLOURS[number])
    draw = ImageDraw.Draw(img)
    draw.rectangle([10, 10, 289, 439], outline='white', width=4)
    draw.text((150, 225), str(number), fill='white', anchor='mm', font=ImageFont.load_default(140))
    return png(img)


def make_comics(tmp: Path) -> None:
    files: dict[str, bytes] = {f'Pages/page{n}.png': comic_page(n) for n in (10, 1, 2)}
    files['ComicInfo.xml'] = b'<?xml version="1.0"?><ComicInfo><Title>Three Pages</Title></ComicInfo>'
    files['__MACOSX/Pages/._page1.png'] = b'not a picture'
    for name, data in files.items():
        (tmp / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp / name).write_bytes(data)
    names = list(files)
    with zipfile.ZipFile(HERE / 'sample.cbz', 'w', zipfile.ZIP_DEFLATED) as z:
        for name in names:
            z.writestr(zipfile.ZipInfo(name, STAMP), files[name], zipfile.ZIP_DEFLATED)
    with tarfile.open(HERE / 'sample.cbt', 'w') as t:
        for name in names:
            info = tarfile.TarInfo(name)
            info.size = len(files[name])
            t.addfile(info, io.BytesIO(files[name]))
    for out, args in {
        'sample.cbr': ['rar', 'a', '-idq', '-s'],
        'protected.cbr': ['rar', 'a', '-idq', '-psecret'],
        'protected-names.cbr': ['rar', 'a', '-idq', '-hpsecret'],
        'sample.cb7': ['7z', 'a', '-t7z'],
        'protected.cb7': ['7z', 'a', '-t7z', '-psecret'],
    }.items():
        (HERE / out).unlink(missing_ok=True)
        run(*args, str(HERE / out), *names, cwd=tmp)


# ---------------------------------------------------------------- e-books

CONTAINER = '''<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>'''

OPF = '''<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:prysmix:bench-notebook</dc:identifier>
    <dc:title>The Bench Notebook</dc:title><dc:creator>Prysmix</dc:creator><dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-12-25T00:00:00Z</meta>
    <meta name="cover" content="cover-picture"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles/book.css" media-type="text/css"/>
    <item id="cover-picture" href="images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="scope" href="images/scope%20trace.png" media-type="image/png"/>
    <item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/two.xhtml" media-type="application/xhtml+xml"/>
    <item id="notes" href="text/notes.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="notes" linear="no"/>
  </spine>
</package>'''

NAV = '''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title/></head><body>
<nav epub:type="toc"><h1>Contents</h1><ol>
  <li><a href="text/one.xhtml">1. Power on</a></li>
  <li><a href="text/two.xhtml">2. The noise floor</a><ol><li><a href="text/two.xhtml#averaging">Averaging</a></li></ol></li>
</ol></nav></body></html>'''

NCX = '''<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head/><docTitle><text>The Bench Notebook</text></docTitle><navMap>
  <navPoint id="p1"><navLabel><text>1. Power on</text></navLabel><content src="text/one.xhtml"/></navPoint>
  <navPoint id="p2"><navLabel><text>2. The noise floor</text></navLabel><content src="text/two.xhtml"/>
    <navPoint id="p3"><navLabel><text>Averaging</text></navLabel><content src="text/two.xhtml#averaging"/></navPoint></navPoint>
</navMap></ncx>'''

CSS = '''h1 { color: #00685f; } p { text-indent: 1em; } .plate { text-align: center; }
@import url("missing.css"); .outside { background: url("https://example.com/x.png"); }'''

HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title/><link rel="stylesheet" href="../styles/book.css" type="text/css"/></head>'

COVER = HEAD + '''<body><div><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 300 400">
<image width="300" height="400" xlink:href="../images/cover.png"/></svg></div></body></html>'''


def filler(count: int, about: str) -> str:
    """Plain paragraphs, enough to scroll."""
    return ''.join(
        f'<p>Entry {i}. The {about} settled after {i * 3} minutes, and the reading was written down before anything else was touched.</p>'
        for i in range(1, count + 1)
    )


ONE = HEAD + f'''<body><h1>1. Power on</h1>
<p>The bench supply came up at five volts, as it should.<a epub:type="noteref" href="notes.xhtml#n1" id="r1"><sup>1</sup></a></p>
<p class="plate"><img src="../images/scope%20trace.png" alt="A sine wave on an oscilloscope"/></p>
<p>The method is described <a href="https://example.com/method">on the web</a>, and the noise is dealt with <a href="two.xhtml#averaging">later on</a>.</p>
{filler(30, 'reference')}<script>document.title = 'ran';</script></body></html>'''

TWO = HEAD + f'''<body><h1>2. The noise floor</h1>{filler(25, 'amplifier')}
<h2 id="averaging">Averaging</h2><p>Sixteen readings halve the noise twice.</p>{filler(5, 'average')}</body></html>'''

NOTES = HEAD + '<body><p id="n1">1. Measured with the meter that was last calibrated. <a href="one.xhtml#r1">Back</a></p></body></html>'


def cover_picture() -> bytes:
    img = Image.new('RGB', (300, 400), (0, 104, 95))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 279, 379], outline='white', width=3)
    draw.multiline_text((150, 200), 'The\nBench\nNotebook', fill='white', anchor='mm', align='center', font=ImageFont.load_default(44))
    return png(img)


def scope_picture() -> bytes:
    import math
    img = Image.new('RGB', (320, 160), (20, 30, 28))
    draw = ImageDraw.Draw(img)
    draw.line([(x, 80 - 55 * math.sin(x / 320 * 6 * math.pi)) for x in range(320)], fill=(120, 230, 180), width=3)
    return png(img)


def epub_bytes(files: dict[str, bytes | str]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        z.writestr(zipfile.ZipInfo('mimetype', STAMP), 'application/epub+zip', zipfile.ZIP_STORED)
        for name, data in files.items():
            z.writestr(zipfile.ZipInfo(name, STAMP), data, zipfile.ZIP_DEFLATED)
    return out.getvalue()


FB2 = '''<?xml version="1.0" encoding="windows-1251"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description><title-info><book-title>The Bench Notebook</book-title><author><first-name>Prysmix</first-name></author>
<annotation><p>Notes from a small lab.</p></annotation><coverpage><image l:href="#cover.png"/></coverpage></title-info></description>
<body><title><p>The Bench Notebook</p></title>
<section id="s1"><title><p>1. Power on</p></title><epigraph><p>Измерь дважды.</p><text-author>Anon</text-author></epigraph>
<p>The bench supply came up at <strong>five</strong> volts, <emphasis>as it should</emphasis>.<a l:href="#n1" type="note">[1]</a></p>
<image l:href="#scope.png" alt="A sine wave"/>{one}<empty-line/><p>The method is <a l:href="https://example.com/method">on the web</a>, the noise <a l:href="#avg">later on</a>.</p></section>
<section><title><p>2. The noise floor</p></title><section>{two}</section>
<section id="avg"><title><p>Averaging</p></title><poem><title><p>Bench rhyme</p></title><stanza><v>Read it once and write it down,</v><v>read it twice and be less wrong.</v></stanza></poem>
<table><tr><th>Readings</th><th>Noise</th></tr><tr><td>16</td><td>1/4</td></tr></table></section></section></body>
<body name="notes"><title><p>Notes</p></title><section id="n1"><title><p>1</p></title><p>Measured with the calibrated meter.</p></section></body>
<binary id="cover.png" content-type="image/png">{cover}</binary><binary id="scope.png" content-type="image/png">{scope}</binary></FictionBook>'''


def make_books(tmp: Path) -> None:
    import base64
    files: dict[str, bytes | str] = {
        'META-INF/container.xml': CONTAINER, 'OPS/book.opf': OPF, 'OPS/nav.xhtml': NAV, 'OPS/toc.ncx': NCX, 'OPS/styles/book.css': CSS,
        'OPS/images/cover.png': cover_picture(), 'OPS/images/scope trace.png': scope_picture(),
        'OPS/text/cover.xhtml': COVER, 'OPS/text/one.xhtml': ONE, 'OPS/text/two.xhtml': TWO, 'OPS/text/notes.xhtml': NOTES,
    }
    epub = HERE / 'sample.epub'
    epub.write_bytes(epub_bytes(files))
    encryption = '''<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData>
<enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><enc:CipherData><enc:CipherReference URI="OPS/text/one.xhtml"/></enc:CipherData></enc:EncryptedData></encryption>'''
    (HERE / 'protected.epub').write_bytes(epub_bytes({**files, 'META-INF/encryption.xml': encryption}))

    # Kindle's older format (MOBI 6) and its newer one (KF8), both without protection, made from the EPUB.
    run('ebook-convert', str(epub), str(tmp / 'old.mobi'), '--mobi-file-type', 'old')
    shutil.copy(tmp / 'old.mobi', HERE / 'sample.mobi')
    run('ebook-convert', str(epub), str(tmp / 'new.azw3'))
    shutil.copy(tmp / 'new.azw3', HERE / 'sample.azw3')
    # The same book with the encryption type of a protected one in its header (its text isn't encrypted).
    data = bytearray((HERE / 'sample.mobi').read_bytes())
    record0 = int.from_bytes(data[78:82], 'big')
    data[record0 + 12:record0 + 14] = (2).to_bytes(2, 'big')
    (HERE / 'protected.azw').write_bytes(data)

    encoded = {name: base64.b64encode(picture).decode() for name, picture in {'cover': cover_picture(), 'scope': scope_picture()}.items()}
    fb2 = FB2.format(one=filler(6, 'reference'), two=filler(6, 'amplifier'), **encoded).encode('windows-1251')
    (HERE / 'sample.fb2').write_bytes(fb2)
    with zipfile.ZipFile(HERE / 'sample.fbz', 'w') as z:
        z.writestr(zipfile.ZipInfo('sample.fb2', STAMP), fb2, zipfile.ZIP_DEFLATED)


# ---------------------------------------------------------------- pictures ImageMagick writes itself

WRITTEN_BY_MAGICK = ['pnm', 'pam', 'pfm', 'cur', 'mng', 'jng', 'pct', 'sgi', 'ras', 'xbm', 'xpm', 'wbmp', 'dpx', 'cin']


def make_magick() -> None:
    card = str(HERE.parent / 'images' / 'webview' / 'sample.png')
    for kind in WRITTEN_BY_MAGICK:
        # A cursor is at most 256 pixels wide, and the text formats would be large at full size.
        size = ['-resize', '160x120'] if kind in ('cur', 'xpm', 'pfm', 'dpx', 'cin') else []
        run('convert', card, *size, f'{kind}:{MAGICK / f"sample.{kind}"}')
    shutil.copy(MAGICK / 'sample.pct', MAGICK / 'sample.pict')


def make_raw_preview() -> None:
    """A camera RAW as far as its preview goes: TIFF data that says the camera was held on its side, then a JPEG."""
    img = Image.new('RGB', (1600, 1200), (40, 80, 220))
    ImageDraw.Draw(img).rectangle([0, 0, 799, 1199], fill=(220, 40, 40))  # The left half as stored: the bottom, upright.
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=80)
    orientation = bytes([0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0])
    (MAGICK / 'preview.nef').write_bytes(b'II*\0' + (8).to_bytes(4, 'little') + b'\1\0' + orientation + bytes(4) + bytes(10) + out.getvalue())


def main() -> None:
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)
        make_comics(tmp / 'comic')
        make_books(tmp)
    make_magick()
    make_raw_preview()
    for path in sorted(HERE.glob('*.*')):
        print(f'{path.stat().st_size:>9,}  {path.name}')


if __name__ == '__main__':
    main()

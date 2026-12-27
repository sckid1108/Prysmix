"""Generate the office fixtures: tests/fixtures/office.

    python tests/fixtures/make_office_fixtures.py

Every file is made here from synthetic content. Needs python-docx, openpyxl, python-pptx, msoffcrypto-tool and Pillow,
and LibreOffice (`soffice`), which writes the .rtf, .odt, .xls and .ods, and works out the workbook's formulas.
"""

from __future__ import annotations

import io
import subprocess
import tempfile
import zipfile
from datetime import date
from pathlib import Path

import docx
import openpyxl
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from msoffcrypto.format.ooxml import OOXMLFile
from PIL import Image
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches as PInches

OUT = Path(__file__).resolve().parent / 'office'
FIXED = (2026, 12, 26, 0, 0, 0)
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'


def picture() -> io.BytesIO:
    img = Image.new('RGB', (200, 100))
    img.putdata([(x * 255 // 200, y * 255 // 100, 120) for y in range(100) for x in range(200)])
    out = io.BytesIO()
    img.save(out, 'PNG')
    out.seek(0)
    return out


def rezip(path: Path, change=lambda name, data: data) -> None:
    """Rewrites a ZIP with fixed dates, so a second run makes the same file."""
    with zipfile.ZipFile(path) as z:
        parts = [(i.filename, change(i.filename, z.read(i))) for i in z.infolist()]
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in parts:
            z.writestr(zipfile.ZipInfo(name, FIXED), data, zipfile.ZIP_DEFLATED)


def soffice(source: Path, to: str, into: Path) -> None:
    subprocess.run(['soffice', '--headless', '--convert-to', to, '--outdir', str(into), str(source)], check=True, capture_output=True)


def link(paragraph, text: str, *, url: str | None = None, anchor: str | None = None) -> None:
    element = OxmlElement('w:hyperlink')
    if url:
        element.set(qn('r:id'), paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True))
    if anchor:
        element.set(qn('w:anchor'), anchor)
    run = OxmlElement('w:r')
    words = OxmlElement('w:t')
    words.text = text
    run.append(words)
    element.append(run)
    paragraph._p.append(element)


def word() -> None:
    d = docx.Document()
    d.core_properties.author = 'Prysmix'
    section = d.sections[0]
    section.header.paragraphs[0].text = 'Bench report'
    section.footer.paragraphs[0].text = 'Rev B'
    d.add_heading('Boost Converter', 0)
    d.add_heading('Scope', 1)
    p = d.add_paragraph('Plain, ')
    p.add_run('bold').bold = True
    p.add_run(', ')
    p.add_run('italic').italic = True
    p.add_run(', ')
    red = p.add_run('red')
    red.font.size = Pt(16)
    red.font.color.rgb = RGBColor(200, 0, 0)
    p.add_run(', 10 µF ±5 Ω — “quoted” 漢字')
    d.add_paragraph('Centred').alignment = WD_ALIGN_PARAGRAPH.CENTER
    for text in ('First point', 'Second point'):
        d.add_paragraph(text, style='List Bullet')
    for text in ('Step one', 'Step two'):
        d.add_paragraph(text, style='List Number')
    table = d.add_table(3, 3)
    table.style = 'Table Grid'
    for r in range(3):
        for c in range(3):
            table.cell(r, c).text = f'r{r}c{c}'
    table.cell(2, 0).merge(table.cell(2, 1))
    d.add_picture(picture(), Inches(3))
    p = d.add_paragraph()
    link(p, 'Jump to the results', anchor='results')
    p.add_run(' or ')
    link(p, 'the web', url='https://example.com/boost')
    # A picture that is a link to the web, which must never be fetched.
    d.add_picture(picture(), Inches(1))
    blip = d.paragraphs[-1]._p.findall('.//' + qn('a:blip'))[0]
    del blip.attrib[qn('r:embed')]
    blip.set(qn('r:link'), d.part.relate_to('https://example.com/linked.png', RT.IMAGE, is_external=True))
    d.add_paragraph()._p.append(parse_xml(
        f'<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:f><m:num><m:r><m:t>Vout</m:t></m:r></m:num>'
        '<m:den><m:r><m:t>Vin</m:t></m:r></m:den></m:f></m:oMath>'))
    d.add_page_break()
    heading = d.add_heading('Results', 1)
    start = OxmlElement('w:bookmarkStart')
    start.set(qn('w:id'), '7')
    start.set(qn('w:name'), 'results')
    heading._p.insert(0, start)
    end = OxmlElement('w:bookmarkEnd')
    end.set(qn('w:id'), '7')
    heading._p.append(end)
    for i in range(30):
        d.add_paragraph(f'Reading {i + 1}: {24 + i / 10:.1f} V')
    path = OUT / 'sample.docx'
    d.save(path)
    rezip(path)
    main = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    for ext, kind in (('dotx', main.replace('document.main', 'template.main')),
                      ('docm', 'application/vnd.ms-word.document.macroEnabled.main+xml'),
                      ('dotm', 'application/vnd.ms-word.template.macroEnabledTemplate.main+xml')):
        other = OUT / f'sample.{ext}'
        other.write_bytes(path.read_bytes())
        rezip(other, lambda name, data, kind=kind: data.replace(main.encode(), kind.encode()) if name == '[Content_Types].xml' else data)
    soffice(path, 'rtf', OUT)
    soffice(path, 'odt', OUT)

    # A document that a program made by putting a web page in it whole.
    d = docx.Document()
    d.add_paragraph('Before')
    path = OUT / 'altchunk.docx'
    d.save(path)

    def with_chunk(name: str, data: bytes) -> bytes:
        if name == '[Content_Types].xml':
            return data.replace(b'<Default ', b'<Default Extension="htm" ContentType="text/html"/><Default ', 1)
        if name == 'word/_rels/document.xml.rels':
            return data.replace(b'</Relationships>', b'<Relationship Id="rIdHtml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="page.htm"/></Relationships>')
        if name == 'word/document.xml':
            return data.replace(b'<w:sectPr', b'<w:altChunk r:id="rIdHtml"/><w:sectPr', 1)
        return data

    rezip(path, with_chunk)
    with zipfile.ZipFile(path, 'a', zipfile.ZIP_DEFLATED) as z:
        z.writestr(zipfile.ZipInfo('word/page.htm', FIXED), '<html><body><h2>From a web page</h2><script>parent.ran = true</script>'
                   '<img src="https://example.com/chunk.png" onerror="parent.ran = true"><p onclick="parent.ran = true">Its text</p></body></html>')


def workbook(tmp: Path) -> None:
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = 'Budget'
    sheet.append(['Item', 'Cost', 'Share', 'Due'])
    for name, cost, due in (('Inductor', 1234.5, date(2026, 1, 15)), ('MOSFET', 765.5, date(2026, 2, 28)), ('Board', -250, None)):
        sheet.append([name, cost, None, due])
    for r in range(2, 5):
        sheet[f'B{r}'].number_format = '#,##0.00;[Red]-#,##0.00'
        sheet[f'C{r}'] = f'=B{r}/B6'
        sheet[f'C{r}'].number_format = '0.0%'
        sheet[f'D{r}'].number_format = 'yyyy-mm-dd'
    sheet['A6'] = 'Total'
    sheet['B6'] = '=SUM(B2:B4)'
    sheet['B6'].number_format = '#,##0.00'
    sheet['A8'] = '<img src=x onerror="ran = true">'
    long = book.create_sheet('Readings')
    long.append(['n', 'Volts'])
    for i in range(3000):
        long.append([i + 1, round(24 + (i % 50) / 10, 1)])
    long.cell(1, 30, 'Far right')
    book.create_sheet('Hidden').sheet_state = 'hidden'
    book['Hidden']['A1'] = 'Not shown'
    source = tmp / 'sample.xlsx'
    book.save(source)
    for ext in ('xlsx', 'xls', 'ods'):
        soffice(source, ext, OUT)


def slides() -> None:
    deck = Presentation()
    deck.slide_width, deck.slide_height = PInches(13.333), PInches(7.5)
    s = deck.slides.add_slide(deck.slide_layouts[0])
    s.shapes.title.text, s.placeholders[1].text = 'Power Stage Review', 'Rev B'
    s = deck.slides.add_slide(deck.slide_layouts[1])
    s.shapes.title.text = 'Requirements'
    frame = s.placeholders[1].text_frame
    frame.text = 'Input 24 V to 36 V'
    q = frame.add_paragraph()
    q.text, q.level = 'Ripple below 20 mV', 1
    run = frame.add_paragraph().add_run()
    run.text = 'Data sheet on the web'
    run.hyperlink.address = 'https://example.com/sheet'
    s = deck.slides.add_slide(deck.slide_layouts[5])
    s.shapes.title.text = 'Table and chart'
    table = s.shapes.add_table(3, 2, PInches(.6), PInches(1.8), PInches(5), PInches(1.5)).table
    for r, row in enumerate((('Rail', 'Amps'), ('3V3', '2'), ('5V0', '4'))):
        for c, text in enumerate(row):
            table.cell(r, c).text = text
    data = CategoryChartData()
    data.categories = ['Q1', 'Q2', 'Q3']
    data.add_series('<img src=x onerror="ran = true">', (3, 5, 2))
    s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, PInches(6.5), PInches(1.6), PInches(6), PInches(4), data)
    s.shapes.add_picture(picture(), PInches(1), PInches(4.5), PInches(3))
    # A picture that is a link to the web, which must never be fetched.
    linked = s.shapes.add_picture(picture(), PInches(4.5), PInches(4.5), PInches(1))
    blip = linked._element.findall('.//' + qn('a:blip'))[0]
    del blip.attrib[qn('r:embed')]
    blip.set(qn('r:link'), s.part.relate_to('https://example.com/linked.png', RT.IMAGE, is_external=True))
    s = deck.slides.add_slide(deck.slide_layouts[5])
    s.shapes.title.text = 'Links'
    web = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, PInches(1), PInches(2), PInches(3), PInches(1.5))
    web.text = 'Web'
    web.click_action.hyperlink.address = 'https://example.com/shape'
    first = s.shapes.add_shape(MSO_SHAPE.DIAMOND, PInches(6), PInches(2), PInches(3), PInches(1.5))
    first.text = 'First'
    first.click_action.target_slide = deck.slides[0]
    path = OUT / 'sample.pptx'
    deck.save(path)
    rezip(path)

    # A film in a slide.
    deck = Presentation()
    s = deck.slides.add_slide(deck.slide_layouts[5])
    s.shapes.title.text = 'A film'
    s.shapes.add_movie(str(OUT.parent / 'video' / 'sample.mp4'), PInches(2), PInches(2), PInches(4), PInches(3), poster_frame_image=picture(), mime_type='video/mp4')
    path = OUT / 'film.pptx'
    deck.save(path)
    rezip(path)


def protect(name: str) -> None:
    source = OOXMLFile((OUT / f'sample.{name}').open('rb'))
    with (OUT / f'protected.{name}').open('wb') as out:
        source.encrypt('secret', out)


def protect_with_office(name: str, filter_name: str) -> None:
    """LibreOffice's own passwords, for the kinds msoffcrypto can't write."""
    script = (
        'import uno, sys, time\n'
        'from com.sun.star.beans import PropertyValue\n'
        'def prop(n, v):\n    p = PropertyValue(); p.Name = n; p.Value = v; return p\n'
        'ctx = uno.getComponentContext()\n'
        'resolver = ctx.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", ctx)\n'
        'for _ in range(60):\n    try:\n        remote = resolver.resolve("uno:pipe,name=prysmix;urp;StarOffice.ComponentContext"); break\n    except Exception: time.sleep(0.5)\n'
        'desktop = remote.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", remote)\n'
        'doc = desktop.loadComponentFromURL(uno.systemPathToFileUrl(sys.argv[1]), "_blank", 0, (prop("Hidden", True),))\n'
        'doc.storeToURL(uno.systemPathToFileUrl(sys.argv[2]), (prop("FilterName", sys.argv[3]), prop("Password", "secret")))\n'
        'doc.close(True)\n'
        'try: desktop.terminate()\nexcept Exception: pass\n')
    office = subprocess.Popen(['soffice', '--headless', '--norestore', '--accept=pipe,name=prysmix;urp;'])
    subprocess.run(['python3', '-c', script, str(OUT / f'sample.{name}'), str(OUT / f'protected.{name}'), filter_name], check=True)
    office.wait(30)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        word()
        workbook(Path(tmp))
        slides()
    for name in ('docx', 'xlsx', 'pptx'):
        protect(name)
    protect_with_office('xls', 'MS Excel 97')
    protect_with_office('odt', 'writer8')
    for path in sorted(OUT.iterdir()):
        print(f'{path.name:18} {path.stat().st_size:>8,} B')


if __name__ == '__main__':
    main()

"""Generate Prysmix's test fixtures and their README.

Every file is made here from synthetic content: Pillow drawings, and ffmpeg's
testsrc2 and sine sources. No third-party media is used. Run it from anywhere:

    python tests/fixtures/make_fixtures.py

Needs Python 3.11+, Pillow (with WebP, AVIF and OpenJPEG) and ffmpeg/ffprobe on PATH
(built with libx264, libx265, libvpx, libtheora, libvorbis, libopus, libmp3lame
and libjxl). Each file is decoded again after it is written, and none may exceed
2 MB.
"""

from __future__ import annotations

import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

import PIL
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent
MAX_BYTES = 2 * 1024 * 1024


@dataclass
class Fixture:
    path: str  # relative to tests/fixtures, with forward slashes
    what: str
    how: str


FIXTURES: list[Fixture] = []


def add(path: str, what: str, how: str) -> Path:
    FIXTURES.append(Fixture(path, what, how))
    out = ROOT / path
    out.parent.mkdir(parents=True, exist_ok=True)
    return out


def run(*args: str) -> str:
    result = subprocess.run(args, check=True, capture_output=True, text=True)
    return result.stdout


# --------------------------------------------------------------------------- pictures

QUADRANTS = {  # orientation and channel-order markers: a decoder that flips or swaps shows it
    'top-left': (220, 40, 40),
    'top-right': (40, 170, 60),
    'bottom-left': (40, 80, 220),
    'bottom-right': (240, 200, 40),
}


def picture(width: int = 320, height: int = 240, label: str = '') -> Image.Image:
    """An upright test card: gradient, four coloured corners, an up arrow and a label."""
    img = Image.new('RGB', (width, height))
    draw = ImageDraw.Draw(img)
    for y in range(height):
        shade = 70 + int(120 * y / max(1, height - 1))
        draw.line([(0, y), (width, y)], fill=(shade, shade, min(255, shade + 40)))
    s = max(8, min(width, height) // 5)
    draw.rectangle([0, 0, s, s], fill=QUADRANTS['top-left'])
    draw.rectangle([width - s - 1, 0, width - 1, s], fill=QUADRANTS['top-right'])
    draw.rectangle([0, height - s - 1, s, height - 1], fill=QUADRANTS['bottom-left'])
    draw.rectangle([width - s - 1, height - s - 1, width - 1, height - 1], fill=QUADRANTS['bottom-right'])
    cx, cy = width // 2, height // 2
    a = min(width, height) // 4
    draw.polygon([(cx, cy - a), (cx - a // 2, cy), (cx + a // 2, cy)], fill='white')
    draw.rectangle([cx - a // 6, cy, cx + a // 6, cy + a], fill='white')
    if label and min(width, height) >= 64:
        font = ImageFont.load_default(max(10, height // 12))
        draw.text((cx, height - s // 2 - 2), label, fill='white', font=font, anchor='mm')
        draw.text((cx, cy - a - 4), 'TOP', fill='white', font=font, anchor='md')
    return img


def transparent_picture(width: int = 320, height: int = 240) -> Image.Image:
    img = picture(width, height, 'transparent').convert('RGBA')
    alpha = Image.new('L', (width, height))
    adraw = ImageDraw.Draw(alpha)
    for x in range(width):  # alpha ramps from fully transparent (left) to opaque (right)
        adraw.line([(x, 0), (x, height)], fill=int(255 * x / (width - 1)))
    adraw.ellipse([width // 2 - 50, height // 2 - 50, width // 2 + 50, height // 2 + 50], fill=128)
    adraw.rectangle([0, 0, width // 4, height // 4], fill=0)  # a fully transparent corner
    img.putalpha(alpha)
    return img


def frames(count: int = 6, width: int = 160, height: int = 120) -> list[Image.Image]:
    out = []
    for i in range(count):
        img = picture(width, height, f'frame {i + 1}')
        draw = ImageDraw.Draw(img)
        x = 20 + i * (width - 40) // max(1, count - 1)
        draw.ellipse([x - 10, height // 2 - 10, x + 10, height // 2 + 10], fill=(255, 0, 255))
        out.append(img)
    return out


def close_enough(a: Image.Image, b: Image.Image, tolerance: float) -> bool:
    """Same size and pixels: exactly when tolerance is 0, else within a mean per-channel difference.

    A flipped, rotated or channel-swapped decode is far off the mean, while lossy coding stays close.
    """
    a, b = a.convert('RGB'), b.convert('RGB')
    if a.size != b.size:
        return False
    if tolerance == 0:
        return a.tobytes() == b.tobytes()
    ab, bb = a.tobytes(), b.tobytes()
    return sum(abs(p - q) for p, q in zip(ab, bb)) / len(ab) <= tolerance


# --------------------------------------------------------------------------- hand-written formats

def psd_bytes(img: Image.Image, layers: list[tuple[str, Image.Image, int, int]], version: int) -> bytes:
    """A Photoshop document (version 1 = .psd, 2 = .psb): RGB 8-bit, raw channels, optional RGBA layers."""
    w, h = img.size
    big = version == 2
    length = (lambda n: struct.pack('>Q', n)) if big else (lambda n: struct.pack('>I', n))
    header = b'8BPS' + struct.pack('>H', version) + b'\0' * 6 + struct.pack('>HIIHH', 3, h, w, 8, 3)
    color_mode = struct.pack('>I', 0)
    resources = struct.pack('>I', 0)

    layer_info = b''
    if layers:
        records, channel_data = b'', b''
        for name, layer, left, top in layers:
            lw, lh = layer.size
            planes = layer.convert('RGBA').split()  # R, G, B, A
            records += struct.pack('>iiiiH', top, left, top + lh, left + lw, 4)
            for channel_id in (0, 1, 2, -1):
                records += struct.pack('>h', channel_id) + length(2 + lw * lh)
            pascal = bytes([len(name)]) + name.encode('ascii')
            pascal += b'\0' * (-len(pascal) % 4)
            extra = struct.pack('>I', 0) + struct.pack('>I', 0) + pascal
            records += b'8BIMnorm' + bytes([255, 0, 0, 0]) + struct.pack('>I', len(extra)) + extra
            for plane in (planes[0], planes[1], planes[2], planes[3]):
                channel_data += struct.pack('>H', 0) + plane.tobytes()
        body = struct.pack('>h', len(layers)) + records + channel_data
        body += b'\0' * (-len(body) % 4)
        layer_info = length(len(body)) + body
        layer_section = layer_info + struct.pack('>I', 0)  # global layer mask info: empty
    else:
        layer_section = b''
    layer_and_mask = length(len(layer_section)) + layer_section

    r, g, b = img.convert('RGB').split()
    composite = struct.pack('>H', 0) + r.tobytes() + g.tobytes() + b.tobytes()
    return header + color_mode + resources + layer_and_mask + composite


def xcf_rle(data: bytes) -> bytes:
    """GIMP's per-channel tile RLE: 0..126 = repeat next byte n+1 times, 129..255 = 256-n literal bytes."""
    out = bytearray()
    i, n = 0, len(data)
    while i < n:
        run = 1
        while i + run < n and run < 127 and data[i + run] == data[i]:
            run += 1
        if run >= 3:
            out += bytes([run - 1, data[i]])
            i += run
            continue
        start = i
        while i < n and i - start < 127:
            if i + 2 < n and data[i] == data[i + 1] == data[i + 2]:
                break
            i += 1
        out += bytes([256 - (i - start)]) + data[start:i]
    return bytes(out)


def xcf_bytes(w: int, h: int, layers: list[tuple[str, Image.Image, int, int]]) -> bytes:
    """A GIMP XCF (version 0) RGB image with RLE tiles; layers are given top first."""
    def xcf_string(s: str) -> bytes:
        raw = s.encode('utf-8') + b'\0'
        return struct.pack('>I', len(raw)) + raw

    def prop(kind: int, payload: bytes) -> bytes:
        return struct.pack('>II', kind, len(payload)) + payload

    blobs: list[bytes] = []
    # Lay the file out in two passes: the header and layer table first, then each layer's blocks.
    head = b'gimp xcf file\0' + struct.pack('>III', w, h, 0)
    head += prop(17, bytes([1])) + prop(0, b'')  # PROP_COMPRESSION = RLE, PROP_END
    table_size = 4 * (len(layers) + 1) + 4  # layer pointers + 0, channel pointers: just 0
    offset = len(head) + table_size
    layer_pointers = []
    for name, layer, left, top in layers:
        lw, lh = layer.size
        has_alpha = layer.mode == 'RGBA'
        bpp = 4 if has_alpha else 3
        layer_type = 1 if has_alpha else 0
        layer_head = struct.pack('>III', lw, lh, layer_type) + xcf_string(name)
        layer_head += prop(6, struct.pack('>I', 255))  # opacity
        layer_head += prop(8, struct.pack('>I', 1))  # visible
        layer_head += prop(7, struct.pack('>I', 0))  # mode: normal
        layer_head += prop(15, struct.pack('>ii', left, top))  # offsets
        layer_head += prop(0, b'')
        layer_offset = offset
        hierarchy_offset = layer_offset + len(layer_head) + 8
        hierarchy = struct.pack('>III', lw, lh, bpp)
        level_offset = hierarchy_offset + len(hierarchy) + 8
        hierarchy += struct.pack('>II', level_offset, 0)
        tiles_x, tiles_y = -(-lw // 64), -(-lh // 64)
        level_head_size = 8 + 4 * (tiles_x * tiles_y + 1)
        tile_offset = level_offset + level_head_size
        tile_blobs, tile_pointers = [], []
        px = layer.convert('RGBA' if has_alpha else 'RGB')
        for ty in range(tiles_y):
            for tx in range(tiles_x):
                box = (tx * 64, ty * 64, min(lw, tx * 64 + 64), min(lh, ty * 64 + 64))
                tile = px.crop(box)
                encoded = b''.join(xcf_rle(plane.tobytes()) for plane in tile.split())
                tile_pointers.append(tile_offset)
                tile_blobs.append(encoded)
                tile_offset += len(encoded)
        level = struct.pack('>II', lw, lh) + b''.join(struct.pack('>I', p) for p in tile_pointers)
        level += struct.pack('>I', 0)
        layer_blob = layer_head + struct.pack('>II', hierarchy_offset, 0) + hierarchy + level
        layer_blob += b''.join(tile_blobs)
        layer_pointers.append(layer_offset)
        blobs.append(layer_blob)
        offset += len(layer_blob)
    table = b''.join(struct.pack('>I', p) for p in layer_pointers) + struct.pack('>I', 0)
    table += struct.pack('>I', 0)
    return head + table + b''.join(blobs)


def xcf_check(data: bytes) -> list[tuple[str, Image.Image, int, int]]:
    """Read back what xcf_bytes writes (version 0, RLE), to check the layout's pointers and tiles."""
    assert data.startswith(b'gimp xcf file\0')
    pos = 14 + 12

    def u32(at: int) -> int:
        return struct.unpack_from('>I', data, at)[0]

    def props(at: int) -> tuple[dict[int, bytes], int]:
        found = {}
        while True:
            kind, size = struct.unpack_from('>II', data, at)
            found[kind] = data[at + 8:at + 8 + size]
            at += 8 + size
            if kind == 0:
                return found, at

    image_props, pos = props(pos)
    assert image_props[17] == bytes([1])
    pointers = []
    while (p := u32(pos)) != 0:
        pointers.append(p)
        pos += 4
    layers = []
    for p in pointers:
        lw, lh, layer_type = struct.unpack_from('>III', data, p)
        name_len = u32(p + 12)
        name = data[p + 16:p + 16 + name_len - 1].decode()
        layer_props, at = props(p + 16 + name_len)
        left, top = struct.unpack('>ii', layer_props[15])
        hierarchy = u32(at)
        hw, hh, bpp = struct.unpack_from('>III', data, hierarchy)
        assert (hw, hh) == (lw, lh) and bpp == (4 if layer_type == 1 else 3)
        level = u32(hierarchy + 12)
        assert u32(hierarchy + 16) == 0
        assert struct.unpack_from('>II', data, level) == (lw, lh)
        mode = 'RGBA' if bpp == 4 else 'RGB'
        out = Image.new(mode, (lw, lh))
        tiles_x, tiles_y = -(-lw // 64), -(-lh // 64)
        for t in range(tiles_x * tiles_y):
            tile_at = u32(level + 8 + 4 * t)
            tx, ty = t % tiles_x, t // tiles_x
            tw, th = min(64, lw - tx * 64), min(64, lh - ty * 64)
            planes, at = [], tile_at
            for _ in range(bpp):
                plane = bytearray()
                while len(plane) < tw * th:
                    op = data[at]
                    if op <= 126:
                        plane += bytes([data[at + 1]]) * (op + 1)
                        at += 2
                    elif op >= 129:
                        plane += data[at + 1:at + 1 + 256 - op]
                        at += 1 + 256 - op
                    else:
                        raise AssertionError('long runs are never written')
                assert len(plane) == tw * th
                planes.append(Image.frombytes('L', (tw, th), bytes(plane)))
            out.paste(Image.merge(mode, planes), (tx * 64, ty * 64))
        assert u32(level + 8 + 4 * tiles_x * tiles_y) == 0
        layers.append((name, out, left, top))
    return layers


def tiff_bytes(width: int, height: int, tags: list[tuple[int, int, object]], strip: bytes) -> bytes:
    """A little-endian single-IFD TIFF. tags: (tag, type, value or list). StripOffsets is filled in."""
    codes = {1: 'B', 3: 'H', 4: 'I'}
    entries = sorted(tags + [(273, 4, [0]), (279, 4, [len(strip)])], key=lambda t: t[0])
    ifd_offset = 8
    ifd_size = 2 + 12 * len(entries) + 4
    extra_offset = ifd_offset + ifd_size
    extra = bytearray()
    encoded = []
    for tag, kind, value in entries:
        if kind == 2:
            payload = str(value).encode('ascii') + b'\0'
            count = len(payload)
        else:
            values = value if isinstance(value, list) else [value]
            if kind in (5, 10):
                fmt = '<II' if kind == 5 else '<ii'
                payload = b''.join(struct.pack(fmt, *v) for v in values)
            else:
                payload = struct.pack('<' + codes[kind] * len(values), *values)
            count = len(values)
        encoded.append([tag, kind, count, payload])
    for item in encoded:
        if len(item[3]) > 4:
            item.append(extra_offset + len(extra))
            extra += item[3] + b'\0' * (len(item[3]) % 2)
    strip_offset = extra_offset + len(extra)
    out = bytearray(b'II*\0' + struct.pack('<I', ifd_offset) + struct.pack('<H', len(entries)))
    for item in encoded:
        tag, kind, count, payload = item[:4]
        if tag == 273:
            payload = struct.pack('<I', strip_offset)
        if len(payload) <= 4:
            out += struct.pack('<HHI', tag, kind, count) + payload + b'\0' * (4 - len(payload))
        else:
            out += struct.pack('<HHII', tag, kind, count, item[4])
    out += struct.pack('<I', 0) + extra + strip
    return bytes(out)


def srgb_to_linear(v: int) -> float:
    c = v / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def dng_bytes(img: Image.Image) -> bytes:
    """A DNG 1.4 raw: RGGB Bayer mosaic, 16-bit samples, 12-bit white level, linear sRGB camera."""
    w, h = img.size
    white = 4095
    lut = [round(srgb_to_linear(v) * white) for v in range(256)]
    rgb = img.convert('RGB').load()
    samples = []
    for y in range(h):
        for x in range(w):
            channel = (0 if x % 2 == 0 else 1) if y % 2 == 0 else (1 if x % 2 == 0 else 2)
            samples.append(lut[rgb[x, y][channel]])
    strip = struct.pack(f'<{len(samples)}H', *samples)
    xyz_to_srgb = [3.2406, -1.5372, -0.4986, -0.9689, 1.8758, 0.0415, 0.0557, -0.2040, 1.0570]
    tags = [
        (254, 4, 0),  # NewSubfileType: main image
        (256, 4, w), (257, 4, h),
        (258, 3, 16),  # BitsPerSample
        (259, 3, 1),  # Compression: none
        (262, 3, 32803),  # PhotometricInterpretation: CFA
        (271, 2, 'Prysmix'), (272, 2, 'Synthetic Bayer'),
        (274, 3, 1),  # Orientation
        (277, 3, 1),  # SamplesPerPixel
        (278, 4, h),  # RowsPerStrip
        (284, 3, 1),  # PlanarConfiguration
        (305, 2, 'Prysmix make_fixtures.py'),
        (33421, 3, [2, 2]),  # CFARepeatPatternDim
        (33422, 1, [0, 1, 1, 2]),  # CFAPattern: RGGB
        (50706, 1, [1, 4, 0, 0]),  # DNGVersion
        (50707, 1, [1, 1, 0, 0]),  # DNGBackwardVersion
        (50708, 2, 'Prysmix Synthetic Bayer'),  # UniqueCameraModel
        (50710, 1, [0, 1, 2]),  # CFAPlaneColor
        (50711, 3, 1),  # CFALayout: rectangular
        (50714, 3, 0),  # BlackLevel
        (50717, 3, white),  # WhiteLevel
        (50721, 10, [(round(v * 10000), 10000) for v in xyz_to_srgb]),  # ColorMatrix1
        (50728, 5, [(1, 1), (1, 1), (1, 1)]),  # AsShotNeutral
        (50778, 3, 21),  # CalibrationIlluminant1: D65
    ]
    return tiff_bytes(w, h, tags, strip)


def tiff_tags(data: bytes) -> dict[int, tuple[int, int, int]]:
    """The first IFD's tags of a little-endian TIFF: tag -> (type, count, value or offset)."""
    assert data[:4] == b'II*\0'
    ifd = struct.unpack_from('<I', data, 4)[0]
    count = struct.unpack_from('<H', data, ifd)[0]
    tags = {}
    previous = -1
    for i in range(count):
        tag, kind, n, value = struct.unpack_from('<HHII', data, ifd + 2 + 12 * i)
        assert tag > previous, 'TIFF tags must be in ascending order'
        previous = tag
        tags[tag] = (kind, n, value)
    return tags


def boxes(data: bytes, start: int = 0, end: int | None = None) -> list[tuple[bytes, int, int]]:
    """ISO BMFF boxes in data[start:end]: (type, payload start, payload end)."""
    end = len(data) if end is None else end
    out = []
    while start < end:
        size, kind = struct.unpack_from('>I4s', data, start)
        header = 8
        if size == 1:
            size = struct.unpack_from('>Q', data, start + 8)[0]
            header = 16
        elif size == 0:
            size = end - start
        out.append((kind, start + header, start + size))
        start += size
    return out


def find_box(data: bytes, path: list[bytes], start: int = 0, end: int | None = None) -> tuple[int, int]:
    skip = {b'stsd': 8, b'hvc1': 78, b'meta': 4}  # bytes before a container box's children
    for i, kind in enumerate(path):
        for found, s, e in boxes(data, start, end):
            if found == kind:
                if i == len(path) - 1:
                    return s, e
                start, end = s + skip.get(kind, 0), e
                break
        else:
            raise KeyError(kind)
    raise KeyError(path)


def box(kind: bytes, payload: bytes) -> bytes:
    return struct.pack('>I', 8 + len(payload)) + kind + payload


def full_box(kind: bytes, version: int, flags: int, payload: bytes) -> bytes:
    return box(kind, struct.pack('>I', (version << 24) | flags) + payload)


def heif_bytes(mp4: bytes, width: int, height: int, brand: bytes, compatible: list[bytes]) -> bytes:
    """Wrap the single HEVC frame of an mp4 as a HEIF still image (one 'hvc1' item, no thumbnails)."""
    hvcc_s, hvcc_e = find_box(mp4, [b'moov', b'trak', b'mdia', b'minf', b'stbl', b'stsd', b'hvc1', b'hvcC'])
    hvcc = mp4[hvcc_s:hvcc_e]
    stsz_s, _ = find_box(mp4, [b'moov', b'trak', b'mdia', b'minf', b'stbl', b'stsz'])
    stco_s, _ = find_box(mp4, [b'moov', b'trak', b'mdia', b'minf', b'stbl', b'stco'])
    sample_size = struct.unpack_from('>I', mp4, stsz_s + 4)[0] or struct.unpack_from('>I', mp4, stsz_s + 12)[0]
    sample_offset = struct.unpack_from('>I', mp4, stco_s + 8)[0]
    sample = mp4[sample_offset:sample_offset + sample_size]
    length_size = (hvcc[21] & 3) + 1
    nals, at = [], 0
    while at < len(sample):  # keep the coded slices, drop SEI (encoder banners)
        n = int.from_bytes(sample[at:at + length_size], 'big')
        nal = sample[at + length_size:at + length_size + n]
        if (nal[0] >> 1) & 0x3F not in (39, 40):
            nals.append(sample[at:at + length_size + n])
        at += length_size + n
    item_data = b''.join(nals)

    ftyp = box(b'ftyp', brand + struct.pack('>I', 0) + b''.join(compatible))
    hdlr = full_box(b'hdlr', 0, 0, struct.pack('>I', 0) + b'pict' + b'\0' * 12 + b'\0')
    pitm = full_box(b'pitm', 0, 0, struct.pack('>H', 1))
    infe = full_box(b'infe', 2, 0, struct.pack('>HH', 1, 0) + b'hvc1' + b'\0')
    iinf = full_box(b'iinf', 0, 0, struct.pack('>H', 1) + infe)
    ispe = full_box(b'ispe', 0, 0, struct.pack('>II', width, height))
    colr = box(b'colr', b'nclx' + struct.pack('>HHHB', 1, 13, 6, 0x80))  # BT.709/sRGB, BT.601 matrix, full range
    ipco = box(b'ipco', box(b'hvcC', hvcc) + ispe + colr)
    ipma = full_box(b'ipma', 0, 0, struct.pack('>IHB', 1, 1, 3) + bytes([0x81, 0x02, 0x83]))
    iprp = box(b'iprp', ipco + ipma)

    def meta_with(offset: int) -> bytes:
        iloc = full_box(b'iloc', 0, 0, bytes([0x44, 0x00]) + struct.pack('>HHHHII', 1, 1, 0, 1, offset, len(item_data)))
        return full_box(b'meta', 0, 0, hdlr + pitm + iloc + iinf + iprp)

    head = ftyp + meta_with(0)
    mdat_payload_offset = len(head) + 8
    return ftyp + meta_with(mdat_payload_offset) + box(b'mdat', item_data)


# --------------------------------------------------------------------------- ffmpeg helpers

FF_QUIET = ['-hide_banner', '-loglevel', 'error', '-y']
FF_CLEAN = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact']
VIDEO_SRC = ['-f', 'lavfi', '-i', 'testsrc2=size=192x144:rate=25:duration=2',
             '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2']
AUDIO_SRC = ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=2']


def probe(path: Path) -> str:
    info = json.loads(run('ffprobe', '-v', 'error', '-show_entries', 'format=format_name:stream=codec_type,codec_name',
                          '-of', 'json', str(path)))
    streams = ', '.join(f"{s['codec_type']} {s['codec_name']}" for s in info['streams'])
    return f"{info['format']['format_name']}: {streams}"


def ffmpeg_decode(path: Path, tmp: Path) -> Image.Image:
    out = tmp / (path.name + '.decoded.png')
    run('ffmpeg', *FF_QUIET, '-i', str(path), '-frames:v', '1', '-pix_fmt', 'rgb24', str(out))
    with Image.open(out) as decoded:
        return decoded.convert('RGB')


# --------------------------------------------------------------------------- the fixtures

VIDEOS = [  # extension, ffmpeg options, codec note
    ('mp4', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart']),
    ('m4v', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k']),
    ('mov', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k']),
    ('webm', ['-c:v', 'libvpx-vp9', '-b:v', '200k', '-c:a', 'libopus', '-b:a', '48k']),
    ('mkv', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k']),
    ('avi', ['-c:v', 'mpeg4', '-vtag', 'xvid', '-q:v', '5', '-c:a', 'libmp3lame', '-b:a', '64k']),
    ('ogv', ['-c:v', 'libtheora', '-q:v', '5', '-c:a', 'libvorbis', '-q:a', '2']),
    ('wmv', ['-c:v', 'wmv2', '-b:v', '300k', '-c:a', 'wmav2', '-b:a', '64k']),
    ('flv', ['-c:v', 'flv', '-b:v', '300k', '-c:a', 'libmp3lame', '-ar', '44100', '-b:a', '64k']),
    ('ts', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-f', 'mpegts']),
    ('mts', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'ac3', '-b:a', '96k',
             '-f', 'mpegts', '-mpegts_m2ts_mode', '1']),
    ('mpg', ['-c:v', 'mpeg1video', '-b:v', '400k', '-c:a', 'mp2', '-b:a', '96k', '-f', 'mpeg']),
    ('mpeg', ['-c:v', 'mpeg2video', '-b:v', '400k', '-c:a', 'mp2', '-b:a', '96k', '-f', 'vob']),
]

# Videos the WebView can't play whole: name, ffmpeg options, what it is.
ODD_VIDEOS = [
    ('xvid.mp4', ['-c:v', 'libxvid', '-b:v', '200k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart'],
     '2 s 192x144 video whose sound (AAC) the WebView can play, but not its picture (MPEG-4 ASP)'),
    ('snow.avi', ['-c:v', 'snow', '-strict', '-2', '-pix_fmt', 'yuv420p', '-c:a', 'libmp3lame', '-b:a', '64k'],
     '2 s 192x144 video in Snow, which Prysmix has no decoder for'),
    ('sample.vob', ['-s', '176x144', '-c:v', 'mpeg2video', '-b:v', '400k', '-c:a', 'ac3', '-b:a', '96k', '-f', 'vob'],
     '2 s 176x144 video with a 440 Hz tone, as on a DVD'),
    ('sample.3gp', ['-s', '176x144', '-c:v', 'h263', '-b:v', '300k', '-c:a', 'aac', '-b:a', '64k'],
     '2 s 176x144 video with a 440 Hz tone, as from an old phone'),
    ('sample.asf', ['-s', '176x144', '-c:v', 'wmv2', '-b:v', '300k', '-c:a', 'wmav2', '-b:a', '64k'],
     '2 s 176x144 video with a 440 Hz tone'),
    ('sample.m2v', ['-s', '176x144', '-an', '-c:v', 'mpeg2video', '-b:v', '600k', '-f', 'mpeg2video'],
     '2 s 176x144 bare MPEG-2 video, with no sound, length or index'),
    ('sample.divx', ['-s', '176x144', '-c:v', 'mpeg4', '-vtag', 'DX50', '-q:v', '5', '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'avi'],
     '2 s 176x144 video with a 440 Hz tone, an AVI by another name'),
    ('sound-only.asf', ['-vn', '-c:a', 'wmav2', '-b:a', '64k'], '2 s 440 Hz tone in a video format, with no picture'),
]

AUDIOS = [
    ('mp3', ['-c:a', 'libmp3lame', '-b:a', '64k']),
    ('wav', ['-c:a', 'pcm_s16le', '-ac', '1']),
    ('flac', ['-c:a', 'flac']),
    ('aac', ['-c:a', 'aac', '-b:a', '64k']),
    ('m4a', ['-c:a', 'aac', '-b:a', '64k']),
    ('ogg', ['-c:a', 'libvorbis', '-q:a', '2']),
    ('opus', ['-c:a', 'libopus', '-b:a', '32k']),
    ('aiff', ['-c:a', 'pcm_s16be', '-ac', '1']),
    ('wma', ['-c:a', 'wmav2', '-b:a', '64k']),
]


def make_media() -> None:
    for ext, options in VIDEOS:
        out = add(f'video/sample.{ext}', '2 s 192x144 video with a 440 Hz tone', '')
        run('ffmpeg', *FF_QUIET, *VIDEO_SRC, *options, '-shortest', *FF_CLEAN, str(out))
        FIXTURES[-1].how = f'ffmpeg testsrc2 + sine ({probe(out)})'
    for name, options, what in ODD_VIDEOS:
        out = add(f'video/{name}', what, '')
        run('ffmpeg', *FF_QUIET, *VIDEO_SRC, *options, '-shortest', *FF_CLEAN, str(out))
        FIXTURES[-1].how = f'ffmpeg testsrc2 + sine ({probe(out)})'
    for ext, options in AUDIOS:
        out = add(f'audio/sample.{ext}', '2 s 440 Hz tone', '')
        run('ffmpeg', *FF_QUIET, *AUDIO_SRC, *options, *FF_CLEAN, str(out))
        FIXTURES[-1].how = f'ffmpeg sine ({probe(out)})'


def make_webview_images() -> None:
    base = picture(label='PNG')
    d = 'images/webview'

    def pillow(name: str, what: str, img: Image.Image, fmt: str, how: str, check: float = 0, **kw) -> None:
        out = add(f'{d}/{name}', what, f'Pillow {how}')
        img.save(out, fmt, **kw)
        with Image.open(out) as back:
            back.load()
            assert close_enough(back, img, check), name

    pillow('sample.png', '320x240 RGB test card', base, 'PNG', 'PNG')
    pillow('sample.jpg', '320x240 test card', picture(label='JPG'), 'JPEG', 'JPEG, quality 85', 4, quality=85)
    # JPEG under one of its other extensions (.jfif, .jpe, .pjpeg, .pjp all open like .jpg).
    pillow('sample.jfif', '320x240 test card, a JPEG saved as .jfif', picture(label='JFIF'), 'JPEG', 'JPEG, quality 85', 4,
           quality=85)
    anim = frames()
    out = add(f'{d}/sample.gif', '6-frame animated GIF, 160x120, loops', 'Pillow GIF, save_all, 120 ms frames')
    anim[0].save(out, 'GIF', save_all=True, append_images=anim[1:], duration=120, loop=0)
    with Image.open(out) as back:
        assert back.n_frames == 6
    out = add(f'{d}/sample.apng', '6-frame animated PNG, 160x120, loops', 'Pillow PNG with save_all (APNG), 120 ms frames')
    anim[0].save(out, 'PNG', save_all=True, append_images=anim[1:], duration=120, loop=0)
    with Image.open(out) as back:
        assert back.n_frames == 6 and back.is_animated
    out = add(f'{d}/sample.webp', '6-frame animated WebP, 160x120, loops', 'Pillow WebP (libwebp), save_all, 120 ms frames')
    anim[0].save(out, 'WEBP', save_all=True, append_images=anim[1:], duration=120, loop=0, quality=80)
    with Image.open(out) as back:
        assert back.n_frames == 6
    svg = add(f'{d}/sample.svg', '320x240 SVG test card (vector)', 'Written by hand in make_fixtures.py')
    svg.write_text(SVG, encoding='utf-8', newline='\n')
    pillow('sample.bmp', '320x240 24-bit BMP test card', picture(label='BMP'), 'BMP', 'BMP')
    icon = picture(256, 256, 'ICO')
    out = add(f'{d}/sample.ico', 'Windows icon with 16, 32, 48 and 256 px images', 'Pillow ICO')
    icon.save(out, 'ICO', sizes=[(16, 16), (32, 32), (48, 48), (256, 256)])
    with Image.open(out) as back:
        assert {(16, 16), (32, 32), (48, 48), (256, 256)} <= set(back.info['sizes'])
    pillow('sample.avif', '320x240 AVIF test card', picture(label='AVIF'), 'AVIF', 'AVIF, quality 70', 6, quality=70)

    upright = picture(label='EXIF 6')
    stored = upright.transpose(Image.Transpose.ROTATE_90)  # stored on its side, 240x320
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90 degrees clockwise to display
    out = add(f'{d}/exif-orientation-6.jpg',
              'JPEG stored 240x320 on its side with EXIF Orientation 6; shown upright it is 320x240 with TOP up',
              'Pillow JPEG, pixels rotated 90 degrees anticlockwise, EXIF Orientation = 6')
    stored.save(out, 'JPEG', quality=85, exif=exif)
    with Image.open(out) as back:
        assert back.size == (240, 320) and back.getexif()[0x0112] == 6
        assert close_enough(ImageOps.exif_transpose(back), upright, 4)

    clear = transparent_picture()
    out = add(f'{d}/transparent.png',
              '320x240 RGBA PNG: alpha ramps left to right, a fully transparent top-left corner, a half-transparent disc',
              'Pillow PNG, RGBA')
    clear.save(out, 'PNG')
    with Image.open(out) as back:
        assert back.mode == 'RGBA' and back.getpixel((2, 2))[3] == 0 and back.getpixel((319, 239))[3] == 255


SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#46466e"/>
      <stop offset="1" stop-color="#bebee6"/>
    </linearGradient>
  </defs>
  <rect width="320" height="240" fill="url(#bg)"/>
  <rect x="0" y="0" width="48" height="48" fill="#dc2828"/>
  <rect x="272" y="0" width="48" height="48" fill="#28aa3c"/>
  <rect x="0" y="192" width="48" height="48" fill="#2850dc"/>
  <rect x="272" y="192" width="48" height="48" fill="#f0c828"/>
  <polygon points="160,60 130,120 190,120" fill="#ffffff"/>
  <rect x="150" y="120" width="20" height="60" fill="#ffffff"/>
  <text x="160" y="52" font-family="sans-serif" font-size="18" fill="#ffffff" text-anchor="middle">TOP</text>
  <text x="160" y="222" font-family="sans-serif" font-size="18" fill="#ffffff" text-anchor="middle">SVG</text>
</svg>
"""


def make_magick_images(tmp: Path) -> None:
    d = 'images/magick'

    def pillow(name: str, what: str, img: Image.Image, fmt: str, how: str, check: int = 0, **kw) -> None:
        out = add(f'{d}/{name}', what, f'Pillow {how}')
        img.save(out, fmt, **kw)
        with Image.open(out) as back:
            back.load()
            assert close_enough(back.convert('RGB'), img.convert('RGB'), check), name

    pillow('sample.tif', '320x240 RGB TIFF test card', picture(label='TIF'), 'TIFF', 'TIFF, LZW', compression='tiff_lzw')
    pages = [picture(label='TIFF page 1'), picture(label='page 2').transpose(Image.Transpose.FLIP_TOP_BOTTOM),
             Image.new('RGB', (320, 240), (200, 0, 200))]
    out = add(f'{d}/sample.tiff', '3-page 320x240 TIFF; page 1 is the upright test card, pages 2 and 3 differ',
              'Pillow TIFF, save_all, deflate')
    pages[0].save(out, 'TIFF', save_all=True, append_images=pages[1:], compression='tiff_adobe_deflate')
    with Image.open(out) as back:
        assert back.n_frames == 3 and close_enough(back, pages[0], 0)

    composite = picture(label='PSD')
    over = Image.new('RGBA', (120, 80), (255, 0, 255, 160))
    flat = composite.convert('RGBA')
    flat.alpha_composite(over, (100, 80))
    flat = flat.convert('RGB')
    psd_layers = [('Background', composite.convert('RGBA'), 0, 0), ('Magenta box', over, 100, 80)]
    out = add(f'{d}/sample.psd', '320x240 Photoshop document: 2 layers (background, 63% magenta box) + flattened composite',
              'Written by make_fixtures.py (PSD version 1, raw channels)')
    out.write_bytes(psd_bytes(flat, psd_layers, 1))
    with Image.open(out) as back:
        assert back.format == 'PSD' and len(back.layers) == 2 and close_enough(back, flat, 0)
    out = add(f'{d}/sample.psb', '320x240 Photoshop large document (PSB), flattened composite only, no layers',
              'Written by make_fixtures.py (PSD version 2, raw channels)')
    data = psd_bytes(picture(label='PSB'), [], 2)
    out.write_bytes(data)
    assert data[:6] == b'8BPS\0\x02' and struct.unpack_from('>Q', data, 26 + 8)[0] == 0

    xcf_layers = [('Magenta box', over, 100, 80), ('Background', picture(label='XCF'), 0, 0)]  # top first
    out = add(f'{d}/sample.xcf', '320x240 GIMP image: RGB background + 63% magenta RGBA box layer at (100, 80)',
              'Written by make_fixtures.py (XCF version 0, RLE tiles)')
    data = xcf_bytes(320, 240, xcf_layers)
    out.write_bytes(data)
    for (name, img, left, top), (bname, bimg, bleft, btop) in zip(xcf_layers, xcf_check(data)):
        assert (name, left, top) == (bname, bleft, btop) and bimg.tobytes() == img.tobytes()

    pillow('sample.tga', '320x240 24-bit Targa test card', picture(label='TGA'), 'TGA', 'TGA, RLE', compression='tga_rle')
    pillow('sample.dds', '320x240 DirectDraw Surface, DXT1 (BC1) compressed', picture(label='DDS'), 'DDS',
           'DDS, pixel_format DXT1', 8, pixel_format='DXT1')

    src = tmp / 'magick-src.png'
    picture(label='EXR').save(src)
    out = add(f'{d}/sample.exr', '320x240 OpenEXR, half-float RGB, ZIP16 compressed', 'ffmpeg exr encoder from a Pillow test card')
    run('ffmpeg', *FF_QUIET, '-i', str(src), '-c:v', 'exr', '-compression', 'zip16', '-format', 'half', '-pix_fmt', 'gbrpf32le', *FF_CLEAN, str(out))
    assert ffmpeg_decode(out, tmp).size == (320, 240)
    picture(label='HDR').save(src)
    out = add(f'{d}/sample.hdr', '320x240 Radiance RGBE HDR', 'ffmpeg hdr encoder from a Pillow test card')
    run('ffmpeg', *FF_QUIET, '-i', str(src), '-c:v', 'hdr', *FF_CLEAN, str(out))
    assert ffmpeg_decode(out, tmp).size == (320, 240)

    for ext, brand, compatible in (('heic', b'heic', [b'mif1', b'heic']), ('heif', b'mif1', [b'mif1', b'heic', b'miaf'])):
        card = picture(label=ext.upper())
        card.save(src)
        mp4 = tmp / f'{ext}.mp4'
        run('ffmpeg', *FF_QUIET, '-i', str(src), '-frames:v', '1', '-vf', 'scale=out_range=full:out_color_matrix=bt601',
            '-c:v', 'libx265', '-pix_fmt', 'yuv420p', '-color_range', 'pc', '-colorspace', 'bt470bg',
            '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-x265-params', 'log-level=error:keyint=1',
            '-tag:v', 'hvc1', *FF_CLEAN, str(mp4))
        out = add(f'{d}/sample.{ext}', f'320x240 HEIF still, HEVC (x265) coded, brand {brand.decode()}',
                  'HEVC frame from ffmpeg libx265, wrapped in a HEIF container by make_fixtures.py')
        out.write_bytes(heif_bytes(mp4.read_bytes(), 320, 240, brand, compatible))
        assert close_enough(ffmpeg_decode(out, tmp), card, 6), ext

    picture(label='JXL').save(src)
    out = add(f'{d}/sample.jxl', '320x240 JPEG XL test card', 'ffmpeg libjxl encoder from a Pillow test card')
    run('ffmpeg', *FF_QUIET, '-i', str(src), '-c:v', 'libjxl', '-distance', '1', *FF_CLEAN, str(out))
    assert ffmpeg_decode(out, tmp).size == (320, 240)
    pillow('sample.jp2', '320x240 JPEG 2000 (JP2 container) test card', picture(label='JP2'), 'JPEG2000',
           'JPEG 2000 (OpenJPEG), lossless', 0, irreversible=False)
    pillow('sample.qoi', '320x240 QOI test card', picture(label='QOI'), 'QOI', 'QOI')
    pillow('sample.pcx', '320x240 24-bit PCX test card', picture(label='PCX'), 'PCX', 'PCX')
    pillow('sample.ppm', '320x240 binary PPM (P6) test card', picture(label='PPM'), 'PPM', 'PPM (P6)')
    pillow('sample.pgm', '320x240 binary PGM (P5) grey test card', picture(label='PGM').convert('L'), 'PPM', 'PGM (P5)')
    pillow('sample.pbm', '320x240 binary PBM (P4) black-and-white test card', picture(label='PBM').convert('1'), 'PPM',
           'PBM (P4)')

    raw = picture(160, 120, 'DNG')
    out = add(f'{d}/sample.dng', '160x120 camera RAW: DNG 1.4, RGGB Bayer mosaic, 16-bit samples, white level 4095',
              'Written by make_fixtures.py (uncompressed CFA TIFF with DNG tags, linear sRGB colour matrix)')
    data = dng_bytes(raw)
    out.write_bytes(data)
    tags = tiff_tags(data)
    assert tags[262][2] == 32803 and tags[50706][2] == 0x00000401 and tags[256][2] == 160 and tags[257][2] == 120
    assert tags[273][2] + tags[279][2] == len(data) and tags[279][2] == 160 * 120 * 2


MIXED = [  # natural order; the extension varies so the folder mixes kinds
    ('img1.png', 'images/webview/sample.png'),
    ('img2.jpg', 'images/webview/sample.jpg'),
    ('img3.webp', 'images/webview/sample.webp'),
    ('Img4.gif', 'images/webview/sample.gif'),
    ('img5.bmp', 'images/webview/sample.bmp'),
    ('img9.svg', 'images/webview/sample.svg'),
    ('img10.png', 'images/webview/transparent.png'),
    ('img11.mp3', 'audio/sample.mp3'),
    ('img12.mp4', 'video/sample.mp4'),
    ('IMG20.jpeg', 'images/webview/exif-orientation-6.jpg'),
    ('img21.wav', 'audio/sample.wav'),
    ('img100.webm', 'video/sample.webm'),
    ('img101.avif', 'images/webview/sample.avif'),
]


def make_edge_cases() -> None:
    png = (ROOT / 'images/webview/sample.png').read_bytes()
    out = add('edge/damaged.png', 'A PNG cut off part-way through its image data (first 40% of images/webview/sample.png)',
              'Truncated copy made by make_fixtures.py')
    out.write_bytes(png[:len(png) * 2 // 5])
    try:
        with Image.open(out) as back:
            back.load()
        raise AssertionError('damaged.png decoded')
    except OSError:
        pass
    out = add('edge/unsupported.xyz', 'A file whose extension Prysmix does not support (plain text)',
              'Written by make_fixtures.py')
    out.write_text('Prysmix test fixture: .xyz is not a supported format.\n', encoding='ascii', newline='\n')
    out = add('edge/photo #1.png', 'Copy of images/webview/sample.png named with "#" (Windows forbids "?" in file names)',
              'Copied by make_fixtures.py')
    shutil.copyfile(ROOT / 'images/webview/sample.png', out)

    for name, source in MIXED:
        out = add(f'mixed/{name}', f'Copy of {source}', 'Copied by make_fixtures.py')
        shutil.copyfile(ROOT / source, out)
    out = add('mixed/.hidden.png', 'Hidden file (dot-name) among the mixed files: folder listing must skip it',
              'Copy of images/webview/sample.png, by make_fixtures.py')
    shutil.copyfile(ROOT / 'images/webview/sample.png', out)
    out = add('mixed/subfolder/img6.png', 'A file inside a sub-folder of mixed: folder listing must skip the sub-folder',
              'Copy of images/webview/sample.png, by make_fixtures.py')
    shutil.copyfile(ROOT / 'images/webview/sample.png', out)


# --------------------------------------------------------------------------- README

def natural_key(name: str) -> list[object]:
    parts, digits, text = [], '', ''
    for ch in name.lower():
        if ch.isdigit():
            if text:
                parts.append((1, text))
                text = ''
            digits += ch
        else:
            if digits:
                parts.append((0, int(digits)))
                digits = ''
            text += ch
    parts.append((0, int(digits)) if digits else (1, text))
    return parts


def write_readme() -> None:
    natural = [name for name, _ in MIXED]
    assert sorted(natural, key=natural_key) == natural
    plain = sorted(natural)
    assert plain != natural
    ffmpeg_version = run('ffmpeg', '-hide_banner', '-version').splitlines()[0].split(' Copyright')[0]
    sections = [
        ('video', 'Video (spec/requirements/media)'),
        ('audio', 'Audio (spec/requirements/media)'),
        ('images/webview', 'Images shown by the WebView (spec/requirements/images)'),
        ('images/magick', 'Images decoded by ImageMagick (spec/requirements/images)'),
        ('edge', 'Edge cases'),
        ('mixed', 'Mixed folder'),
    ]
    lines = [
        '# Test fixtures',
        '',
        'Small files for testing Prysmix: one per v1 format, plus edge cases and a mixed folder.',
        '',
        '## Source and licence',
        '',
        'Every file here was generated for Prysmix by `make_fixtures.py` in this folder, from synthetic',
        "content only: test cards drawn with Pillow (labels in Pillow's bundled default font, Aileron, which",
        "is CC0), and ffmpeg's `testsrc2` video and `sine` audio sources. No third-party photos, footage or",
        "sounds are used. The files are part of Prysmix and are covered by the project's GPLv3 licence.",
        '',
        f'Made with Python {sys.version.split()[0]}, Pillow {PIL.__version__} and {ffmpeg_version}.',
        'Run `python tests/fixtures/make_fixtures.py` to remake them and this README. The script decodes each',
        'file again after writing it (Pillow, or ffmpeg for EXR, HDR, JPEG XL and HEIF; PSB, XCF and DNG',
        "are checked by reading back their structure), and fails if any file is over 2 MB.",
        '',
        'Most images are a 320x240 test card: a gradient with red (top-left), green (top-right), blue',
        '(bottom-left) and yellow (bottom-right) corners, a white arrow pointing up, "TOP" above it and the',
        'format name below. A decoder that flips, rotates or swaps colour channels shows it at a glance.',
        '',
    ]
    for folder, title in sections:
        lines += [f'## {title}', '', '| File | Size | What it is | How it was made |', '| --- | ---: | --- | --- |']
        for f in FIXTURES:
            if f.path.startswith(folder + '/'):
                size = (ROOT / f.path).stat().st_size
                lines.append(f'| `{f.path}` | {size:,} B | {f.what} | {f.how} |')
        lines.append('')
        if folder == 'mixed':
            lines += [
                f'`mixed/` holds {len(MIXED)} supported files of mixed kinds, plus `.hidden.png` and',
                '`subfolder/`, which folder listing must skip.',
                '',
                'Natural, case-insensitive order (what Prysmix steps through):',
                '',
                ', '.join(f'`{n}`' for n in natural),
                '',
                'Plain code-point order, which differs:',
                '',
                ', '.join(f'`{n}`' for n in plain),
                '',
            ]
    lines += [
        '## Not included',
        '',
        'Camera RAWs other than DNG (`.cr2`, `.cr3`, `.nef`, `.arw`, `.orf`, `.raf`, `.rw2`, `.pef`) are',
        "proprietary formats that only the cameras themselves write, and no tool on the build machine can",
        "make them. Samples of unknown licence weren't downloaded. `sample.dng` is the camera RAW fixture.",
        '',
        "A file name with `?` isn't included: Windows doesn't allow it, and the repository must check out",
        'on Windows. `edge/photo #1.png` covers the URL-encoding case with `#`.',
        '',
    ]
    (ROOT / 'README.md').write_text('\n'.join(lines), encoding='utf-8', newline='\n')


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp_name:
        tmp = Path(tmp_name)
        make_media()
        make_webview_images()
        make_magick_images(tmp)
        make_edge_cases()
    too_big = [f.path for f in FIXTURES if (ROOT / f.path).stat().st_size > MAX_BYTES]
    assert not too_big, f'over 2 MB: {too_big}'
    write_readme()
    total = sum((ROOT / f.path).stat().st_size for f in FIXTURES)
    print(f'{len(FIXTURES)} fixtures, {total:,} bytes in all')


if __name__ == '__main__':
    os.chdir(ROOT)
    main()

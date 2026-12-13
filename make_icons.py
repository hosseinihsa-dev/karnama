"""ساخت آیکون‌های chika — بدون هیچ کتابخانه‌ی بیرونی.
اجرا: python3 make_icons.py <پوشه‌ی مقصد>
"""
import base64
import struct
import sys
import zlib

BG = (0, 0, 0)
LIME = (206, 250, 5)
MW = MH = 117
MASK_B64 = (
    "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"
    "NIaVGckVmoSumTTLGV2f8B8VyyEA=="
)
MASK = zlib.decompress(base64.b64decode(MASK_B64))


def sample_alpha(u, v):
    fx = u * (MW - 1)
    fy = v * (MH - 1)
    x0 = min(MW - 1, max(0, int(fx)))
    y0 = min(MH - 1, max(0, int(fy)))
    x1 = min(MW - 1, x0 + 1)
    y1 = min(MH - 1, y0 + 1)
    tx = fx - x0
    ty = fy - y0
    a00 = MASK[y0 * MW + x0]
    a10 = MASK[y0 * MW + x1]
    a01 = MASK[y1 * MW + x0]
    a11 = MASK[y1 * MW + x1]
    return int(
        (a00 * (1.0 - tx) + a10 * tx) * (1.0 - ty)
        + (a01 * (1.0 - tx) + a11 * tx) * ty
    )


def png(size, rows):
    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(rows), 9))
        + chunk(b"IEND", b"")
    )


def build(size, ratio):
    box = max(1, int(size * ratio))
    ox = (size - box) // 2
    oy = (size - box) // 2
    blend = [bytes(BG[i] + (LIME[i] - BG[i]) * a // 255 for i in range(3)) for a in range(256)]
    rows = bytearray()
    denom = max(1, box - 1)
    for y in range(size):
        rows.append(0)
        in_y = oy <= y < oy + box
        v = (y - oy) / denom if in_y else 0.0
        for x in range(size):
            if in_y and ox <= x < ox + box:
                a = sample_alpha((x - ox) / denom, v)
            else:
                a = 0
            rows += blend[a]
    return png(size, rows)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    specs = [
        ("icon-maskable.png", 512, 0.50),
        ("icon-512.png", 512, 0.62),
        ("icon-192.png", 192, 0.62),
        ("logo-karnama.png", 512, 0.72),
    ]
    for name, size, ratio in specs:
        with open("%s/%s" % (out, name), "wb") as f:
            f.write(build(size, ratio))
    print("icons written to", out)


if __name__ == "__main__":
    main()

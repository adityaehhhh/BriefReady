import { it, expect } from "vitest";
import sharp from "sharp";
import { clean, pins } from "../app/pictures/image";
const image = () =>
  sharp({
    create: { width: 40, height: 20, channels: 3, background: "#2747d9" },
  });
for (const type of ["png", "jpeg", "webp"] as const)
  it("re-encodes " + type + " and removes metadata", async () => {
    const input = await image()
      .withMetadata({ orientation: 6 })
      .toFormat(type)
      .toBuffer();
    const output = Buffer.from(await clean(input, "image/" + type), "base64");
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.width).toBe(20);
  });
it("blocks SVG, mislabeled, oversized and truncated uploads", async () => {
  const png = await image().png().toBuffer();
  for (const b of [
    Buffer.from("<svg></svg>"),
    png.subarray(0, 15),
    Buffer.alloc(5000001),
    await image().jpeg().toBuffer(),
  ])
    await expect(clean(b, "image/png")).rejects.toThrow();
});
it("accepts ten valid pins and rejects extra or invalid notes", () => {
  const pin = { x: 0, y: 100, note: "Here" };
  expect(pins.parse(Array(10).fill(pin))).toHaveLength(10);
  for (const p of [
    Array(11).fill(pin),
    [{ ...pin, x: -1 }],
    [{ ...pin, note: " " }],
    [{ ...pin, y: 101 }],
  ])
    expect(pins.safeParse(p).success).toBe(false);
});

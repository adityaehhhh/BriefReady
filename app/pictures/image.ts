import sharp from "sharp";
import { z } from "zod";
export const pins = z
  .array(
    z.strictObject({
      x: z.number().min(0).max(100),
      y: z.number().min(0).max(100),
      note: z.string().trim().min(1).max(400),
    }),
  )
  .max(10);
export async function clean(bytes: Buffer, type: string) {
  if (!bytes.length || bytes.length > 5_000_000) throw Error("size");
  const format =
    bytes.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "jpeg"
      : bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
            bytes.toString("ascii", 8, 12) === "WEBP"
          ? "webp"
          : "";
  if (!format || type !== "image/" + format) throw Error("format");
  const source = sharp(bytes, {
    limitInputPixels: 40000000,
    failOn: "warning",
  });
  const meta = await source.metadata();
  if (meta.format !== format || (meta.pages || 1) !== 1) throw Error("format");
  const result = await source
    .rotate()
    .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer();
  if (result.length > 4000000) throw Error("size");
  return result.toString("base64");
}

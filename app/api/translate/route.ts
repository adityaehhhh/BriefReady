import { translate, translator } from "../translation";
import { language } from "../../workspace";
import { z } from "zod";
export async function POST(req: Request) {
  if (
    !translator ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    Number(req.headers.get("content-length")) > 48000
  )
    return new Response(null, { status: 403 });
  const data = z
    .object({
      text: z.string().min(1).max(8000),
      target: language,
      source: language,
      consent: z.literal(true),
    })
    .safeParse(await req.json().catch(() => null));
  if (!data.success) return new Response(null, { status: 400 });
  try {
    const { text, target, source } = data.data;
    return Response.json(
      { value: (await translate([text], target, source))[0] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}

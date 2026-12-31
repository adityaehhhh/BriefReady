import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomInt, createHmac, createHash } from "node:crypto";
import { z } from "zod";
import { client } from "../session";
import { deliver } from "../deliver";
import { clean, pins } from "../../pictures/image";
import words from "../../pictures/words.json";
const {
  SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: key,
  APP_ORIGIN: origin,
} = process.env;
const dbClient = () =>
  createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const sign = (s: string) =>
  createHmac("sha256", key!)
    .update("picture:" + s)
    .digest("hex");
const headers = { "Cache-Control": "private, no-store" };
const reply = (status: number, data: object = {}) =>
  Response.json(data, { status, headers });
const secret = z.string().regex(/^[\w-]{43}$/);
const schema = z.strictObject({
  id: z.uuid().optional(),
  token: secret.optional(),
  session: secret.optional(),
  code: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  action: z.enum(["code", "verify", "list", "upload"]),
  round: z.number().int().positive().optional(),
  pins: pins.optional(),
});
async function owner(pid: string) {
  const scoped = await client();
  const {
    data: { user },
  } = await scoped.auth.getUser();
  return (
    user &&
    (
      await scoped
        .from("projects")
        .select("id")
        .eq("owner_id", user.id)
        .eq("id", pid)
        .maybeSingle()
    ).data
  );
}
export async function POST(req: Request) {
  if (!key || !url || !origin) return reply(503);
  if (
    req.headers.get("origin") !== origin ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return reply(403);
  if (Number(req.headers.get("content-length")) > 5050000) return reply(413);
  try {
    const db = dbClient();
    const limited = async (k: string, maximum: number) =>
      !(
        await db
          .rpc("flow_limit", { k: hash("pictures:" + k), maximum })
          .throwOnError()
      ).data;
    if (await limited(req.headers.get("x-real-ip") || "local", 180))
      return reply(429);
    const upload = req.headers
      .get("content-type")
      ?.startsWith("multipart/form-data");
    let body: any,
      file: FormDataEntryValue | null = null;
    try {
      if (upload) {
        const form = await req.formData();
        body = JSON.parse(String(form.get("data")));
        file = form.get("image");
      } else body = await req.json();
    } catch {
      return reply(400);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return reply(400);
    const {
      id,
      token,
      action,
      code,
      session,
      round,
      pins: notes,
    } = parsed.data;
    if (!!id === !!token || !!upload !== (action === "upload"))
      return reply(400);
    if (id && (action !== "list" || !(await owner(id)))) return reply(403);
    const digest = hash(token || "");
    const { data: link } = await db
      .from("client_links")
      .select("project_id,state")
      .eq(id ? "project_id" : "token_hash", id || digest)
      .maybeSingle()
      .throwOnError();
    if (!link || (token && !(link.state.expires > Date.now())))
      return reply(404);
    const pid = link.project_id;
    const { data: p } = await db
      .from("projects")
      .select("client_email,client_language,status")
      .eq("id", pid)
      .maybeSingle()
      .throwOnError();
    if (!p || p.status !== "Draft") return reply(404);
    let scope = "owner";
    if (token) {
      const proof = (v: string) => sign(digest + ":" + v);
      if (action === "code") {
        if (
          (await limited("send" + pid, 2)) ||
          (await limited("mail" + p.client_email, 3))
        )
          return reply(429);
        const otp = String(randomInt(100000, 1000000));
        await db
          .from("picture_access")
          .upsert({
            project_id: pid,
            link_hash: digest,
            proof: proof(otp),
            expires: Date.now() + 600000,
            verified: false,
          })
          .throwOnError();
        const t = words[p.client_language as keyof typeof words];
        await deliver(
          p.client_email,
          "BriefReady · " + t.title,
          t.mail.replace("{code}", otp),
        );
        return reply(200);
      }
      if (action === "verify" && code) {
        if (await limited("attempt" + pid, 5)) return reply(429);
        const ticket = randomBytes(32).toString("base64url");
        const { data } = await db
          .from("picture_access")
          .update({
            verified: true,
            proof: proof(ticket),
            expires: Date.now() + 1800000,
          })
          .eq("project_id", pid)
          .eq("link_hash", digest)
          .eq("verified", false)
          .eq("proof", proof(code))
          .gt("expires", Date.now())
          .select("project_id")
          .maybeSingle()
          .throwOnError();
        return data ? reply(200, { session: ticket }) : reply(401);
      }
      if (!session) return reply(401);
      scope = proof(session);
      const { data: access } = await db
        .from("picture_access")
        .select("project_id")
        .eq("project_id", pid)
        .eq("link_hash", digest)
        .eq("verified", true)
        .eq("proof", scope)
        .gt("expires", Date.now())
        .maybeSingle()
        .throwOnError();
      if (!access) return reply(401);
      if (action === "upload") {
        if (!(file instanceof File) || !round || !notes) return reply(400);
        if (file.size > 5000000) return reply(413);
        if (
          round !== link.state.rounds.length ||
          !["Sent", "Replied"].includes(link.state.stage)
        )
          return reply(409);
        if (await limited("upload" + pid, 15)) return reply(429);
        let pixels;
        try {
          pixels = await clean(
            Buffer.from(await file.arrayBuffer()),
            file.type,
          );
        } catch {
          return reply(415);
        }
        const { data: ok } = await db
          .rpc("save_picture", {
            pid,
            r: round,
            digest,
            session_hash: scope,
            image_data: pixels,
            pins: notes,
          })
          .throwOnError();
        if (!ok) return reply(409);
      }
    }
    const { data } = await db
      .from("attachments")
      .select("id,round_no,annotations(n,x,y,note)")
      .eq("project_id", pid)
      .order("created_at")
      .throwOnError();
    const end = Date.now() + 120000;
    return reply(200, {
      items: data.map((a) => ({
        ...a,
        src:
          "/api/pictures?id=" +
          a.id +
          "&end=" +
          end +
          "&side=" +
          (token ? "client" : "owner") +
          "&sig=" +
          sign(a.id + ":" + end + ":" + scope),
      })),
    });
  } catch {
    return reply(503);
  }
}
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams,
      id = q.get("id"),
      end = Number(q.get("end"));
    if (
      !z.uuid().safeParse(id).success ||
      !(end > Date.now() && end <= Date.now() + 120000)
    )
      return reply(404);
    const db = dbClient();
    const { data: a } = await db
      .from("attachments")
      .select("project_id")
      .eq("id", id!)
      .maybeSingle();
    if (!a) return reply(404);
    const pid = a.project_id;
    let scope = "owner";
    const { data: project } = await db
      .from("projects")
      .select("id")
      .eq("id", pid)
      .eq("status", "Draft")
      .maybeSingle();
    if (!project) return reply(404);
    if (q.get("side") === "client") {
      const { data: s } = await db
        .from("picture_access")
        .select("link_hash,proof")
        .eq("project_id", pid)
        .eq("verified", true)
        .gt("expires", Date.now())
        .maybeSingle();
      if (!s) return reply(404);
      const { data: l } = await db
        .from("client_links")
        .select("state")
        .eq("project_id", pid)
        .eq("token_hash", s.link_hash)
        .maybeSingle();
      if (!(l?.state.expires > Date.now())) return reply(404);
      scope = s.proof;
    } else if (!(await owner(pid))) return reply(404);
    if (q.get("sig") !== sign(id + ":" + end + ":" + scope)) return reply(404);
    const { data } = await db
      .from("attachments")
      .select("pixels")
      .eq("id", id!)
      .single()
      .throwOnError();
    return new Response(new Uint8Array(Buffer.from(data.pixels, "base64")), {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  } catch {
    return reply(404);
  }
}

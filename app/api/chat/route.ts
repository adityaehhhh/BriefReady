import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { language } from "../../workspace";
import { answer } from "../../chat/answer";
import { initial, type Flow, type Identity } from "../../flow";
import { client } from "../session";

const {
  SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: key,
  APP_ORIGIN: origin,
} = process.env;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const respond = (body: object = {}, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(req: Request) {
  if (!origin || !url || !key) return respond({}, 503);
  if (
    req.headers.get("origin") !== origin ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return respond({}, 403);
  if (Number(req.headers.get("content-length")) > 8000) return respond({}, 413);
  const parsed = z
    .strictObject({
      id: z.uuid().optional(),
      token: z
        .string()
        .regex(/^[\w-]{43}$/)
        .optional(),
      language,
      index: z.number().int().min(0).max(4).default(0),
      prompt: z.string().trim().min(1).max(600).optional(),
      before: z.number().int().positive().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respond({}, 400);
  const { id, token, language: lang, prompt, before, index } = parsed.data;
  if (!!id === !!token || (prompt && before)) return respond({}, 400);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const limited = async (k: string, maximum: number) =>
      !(
        await db
          .rpc("flow_limit", { k: hash("ask:" + k), maximum })
          .throwOnError()
      ).data;
    let pid = id,
      member: string | null = null;
    let flow: Flow = initial();
    if (token) {
      if (await limited(req.headers.get("x-real-ip") || "local", 240))
        return respond({}, 429);
      const { data: link } = await db
        .from("client_links")
        .select("project_id,state")
        .eq("token_hash", hash(token))
        .maybeSingle()
        .throwOnError();
      if (!link?.state?.expires || link.state.expires <= Date.now())
        return respond({}, 404);
      pid = link.project_id;
      flow = link.state;
    } else {
      const scoped = await client();
      const {
        data: { user },
      } = await scoped.auth.getUser();
      if (!user) return respond({}, 401);
      // The project read policy enforces verified email, MFA, and current membership.
      const { data: access } = await scoped
        .from("projects")
        .select("id")
        .eq("id", id!)
        .maybeSingle()
        .throwOnError();
      if (!access) return respond({}, 403);
      member = user.id;
    }
    if (!pid) return respond({}, 404);
    if (await limited(pid + ":" + (member || "client"), 60))
      return respond({}, 429);
    const { data: p } = await db
      .from("projects")
      .select("title,request,client_name,client_language,status")
      .eq("id", pid)
      .maybeSingle()
      .throwOnError();
    if (!p || (!member && p.status !== "Draft")) return respond({}, 404);
    const columns = "id,prompt,answer,created_at,language";
    if (!prompt) {
      let query = db
        .from("chat_messages")
        .select(columns)
        .eq("project_id", pid);
      query = member
        ? query.eq("member_id", member)
        : query.is("member_id", null);
      if (before) query = query.lt("id", before);
      const { data: rows } = await query
        .order("id", { ascending: false })
        .limit(11)
        .throwOnError();
      return respond({
        messages: rows.slice(0, 10).reverse(),
        more: rows.length > 10,
      });
    }
    if (member) {
      const { data: link } = await db
        .from("client_links")
        .select("state")
        .eq("project_id", pid)
        .maybeSingle()
        .throwOnError();
      flow = link?.state || initial();
    }
    const identity: Identity = {
      title: p.title,
      name: p.client_name,
      language: p.client_language,
      request: p.request,
    };
    // No chat text is forwarded to the workflow mutation endpoint or a model.
    const result = answer(
      identity,
      flow,
      member ? "developer" : "client",
      prompt,
      index,
    );
    const { data: saved } = await db
      .from("chat_messages")
      .insert({
        project_id: pid,
        member_id: member,
        prompt,
        language: lang,
        answer: result,
      })
      .select(columns)
      .single()
      .throwOnError();
    return respond({ messages: [saved] });
  } catch {
    return respond({}, 503);
  }
}

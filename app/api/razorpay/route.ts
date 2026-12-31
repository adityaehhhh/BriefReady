import { createClient } from "@supabase/supabase-js";
import { config, parseEvent } from "../../payments/provider";
import { record } from "../../payments/state";
import { scope, type Flow } from "../../flow";
const done = (status: number) => new Response(null, { status });
export async function POST(req: Request) {
  const c = config(),
    { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!c || !url || !key) return done(503);
  if (Number(req.headers.get("content-length")) > 128000) return done(413);
  let parsed;
  try {
    parsed = parseEvent(
      Buffer.from(await req.arrayBuffer()),
      req.headers.get("x-razorpay-signature") || "",
      c.webhook,
    );
  } catch {
    return done(400);
  }
  if (!parsed) return done(204);
  try {
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: p } = await db
      .from("payments")
      .select("*")
      .eq(parsed.isRefund ? "payment_id" : "order_id", parsed.lookup)
      .maybeSingle()
      .throwOnError();
    if (!p) return done(404);
    if (parsed.units !== p.amount || parsed.currency !== p.currency)
      return done(422);
    const pid = p.project_id;
    for (let i = 0; i < 4; i++) {
      const { data: l } = await db
        .from("client_links")
        .select("*")
        .eq("project_id", pid)
        .single()
        .throwOnError();
      const f: Flow = l.state,
        before = JSON.stringify(f);
      record(f, p.order_id, parsed.event);
      if (JSON.stringify(f) === before) return done(204);
      const { data: project } = await db
        .from("projects")
        .select("request,client_name,title,client_language")
        .eq("id", pid)
        .single()
        .throwOnError();
      const topics = scope(
        {
          request: project.request,
          name: project.client_name,
          title: project.title,
          language: project.client_language,
        },
        f,
      ).open;
      const expected = f.revision++;
      const { data: ok } = await db
        .rpc("write_flow", {
          pid,
          expected,
          payload: f,
          digest: l.token_hash,
          otp: null,
          topics,
          operation: "payment." + parsed.event.kind,
        })
        .throwOnError();
      if (ok) return done(204);
    }
    return done(409);
  } catch {
    return done(503);
  }
}

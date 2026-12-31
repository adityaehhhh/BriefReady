import { config, valid, order, refund } from "../../payments/provider";
import {
  active,
  canAgree,
  sync,
  log,
  record,
  status,
} from "../../payments/state";
import words from "../../payments/words.json";
import { labels } from "../../i18n";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomInt, createHash, createHmac } from "node:crypto";
import { deliver } from "../deliver";
import { z } from "zod";
import {
  action,
  advance,
  initial,
  scope,
  type Flow,
  type Identity,
} from "../../flow";
import { client } from "../session";
import { translate, translator } from "../translation";
const {
  SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: key,
  APP_ORIGIN: origin,
} = process.env;
const schema = z.object({
  id: z.uuid().optional(),
  token: z
    .string()
    .regex(/^[\w-]{43}$/)
    .optional(),
  revision: z.number().int().min(0),
  action,
});
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const reply = (value: object = {}, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
type Challenge = { digest: string; expires: number; tries: number };
async function mail(to: string, code: string, id: Identity) {
  const tr = labels(id.language);
  const subject = tr(
    "BriefReady approval code",
    "BriefReady confirmation code",
  );
  const text = tr(
    "Your code is {code}. It expires in 10 minutes. Use it only to confirm the brief you reviewed.",
    "Aapka code {code} hai. Ye 10 minute tak chalega. Sirf review kiya hua brief confirm karne ke liye use karein.",
  ).replace("{code}", code);
  await deliver(to, subject, text);
}
export async function POST(req: Request) {
  if (!origin || !key || !url) return reply({}, 503);
  if (
    req.headers.get("origin") !== origin ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return reply({}, 403);
  if (Number(req.headers.get("content-length")) > 40000) return reply({}, 413);
  const data = schema.safeParse(await req.json().catch(() => null));
  if (!data.success) return reply({}, 400);
  const { id, token, revision, action: a } = data.data;
  if (!!token === !!id) return reply({}, 400);
  const db = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = Date.now();
  try {
    let pid = id;
    const limited = async (k: string, max: number) =>
      !(await db.rpc("flow_limit", { k: hash(k), maximum: max }).throwOnError())
        .data;
    if (token) {
      if (
        await limited(
          "network:" + (req.headers.get("x-real-ip") || "local"),
          400,
        )
      )
        return reply({}, 429);
      const { data: row } = await db
        .from("client_links")
        .select("project_id")
        .eq("token_hash", hash(token))
        .maybeSingle()
        .throwOnError();
      if (!row) return reply({}, 404);
      pid = row.project_id;
    } else {
      const scoped = await client();
      const {
        data: { user },
      } = await scoped.auth.getUser();
      if (!user) return reply({}, 401);
      const { data: p } = await scoped
        .from("projects")
        .select("id")
        .eq("id", id!)
        .eq("owner_id", user.id)
        .maybeSingle();
      if (!p) return reply({}, 403);
    }
    if (!pid) return reply({}, 404);
    if (await limited(pid + (token ? "client" : "owner"), 120))
      return reply({}, 429);
    const { data: p } = await db
      .from("projects")
      .select("title,request,client_language,client_name,client_email,status")
      .eq("id", pid)
      .maybeSingle()
      .throwOnError();
    if (!p || p.status !== "Draft") return reply({}, 404);
    const { data: row } = await db
      .from("client_links")
      .select("*")
      .eq("project_id", pid)
      .maybeSingle()
      .throwOnError();
    if (token && row?.token_hash !== hash(token)) return reply({}, 404);
    const identity: Identity = {
      request: p.request,
      name: p.client_name,
      title: p.title,
      language: p.client_language,
    };
    const f: Flow = row?.state || initial();
    if (token && (!f.expires || f.expires <= now) && a.kind !== "renew")
      return reply(
        {
          expired: true,
          revision: f.revision,
          renew: f.renew,
          language: p.client_language,
        },
        410,
      );
    const view = (state: Flow) => {
      const flow = structuredClone(state);
      if (!token)
        for (const r of flow.rounds)
          for (const q of r.questions)
            if (q.answer?.status === "draft") delete q.answer;
      return {
        flow,
        paymentsEnabled: !!config(),
        identity,
        ...(!token ? { email: p.client_email, translator } : {}),
      };
    };
    if (a.kind === "read") return reply(view(f));
    if (revision !== f.revision && a.kind !== "signature")
      return reply(a.kind === "renew" ? {} : view(f), 409);
    let checkout: object | undefined;
    let expected = f.revision;
    const gateway = config();
    if (a.kind === "propose" && a.advance && !gateway) return reply({}, 503);
    const paymentCode = a.kind === "payCode" || a.kind === "pay";
    let digest: string | null = row?.token_hash || null;
    let otp: Challenge | null = row?.challenge || null;
    let next: Flow,
      link: string | undefined,
      operation: string = a.kind,
      send = "";
    const sign = (code: string) =>
      createHmac("sha256", key)
        .update(pid + ":" + digest + ":" + (paymentCode ? "pay:" : "") + code)
        .digest("hex");
    if (a.kind === "signature") {
      if (!token || !gateway) return reply({}, 422);
      const saved = f.payments?.find((x) => x.order === a.order);
      if (
        !saved ||
        !valid(saved.order + "|" + a.payment, a.signature, gateway.key)
      )
        return reply({}, 400);
      if (saved.signed === a.payment) return reply(view(f));
      next = structuredClone(f);
      try {
        record(next, saved.order, { kind: "signed", id: a.payment });
      } catch {
        return reply({}, 422);
      }
      next.revision++;
      otp = null;
    } else if (a.kind === "translate") {
      if (
        token ||
        !translator ||
        !["Payment pending", "Ready to approve"].includes(f.stage) ||
        !f.proposal ||
        f.proposal.translation
      )
        return reply({}, 403);
      if (await limited("translate:" + pid, 3)) return reply({}, 429);
      const s = f.proposal;
      const values = await translate(
        [
          ...s.facts.map((x) => x.text),
          s.deliverables,
          s.exclusions,
          s.amount,
          s.terms,
        ],
        identity.language,
      );
      next = {
        ...f,
        proposal: { ...s, translation: { target: identity.language, values } },
        revision: f.revision + 1,
      };
      otp = null;
    } else if (a.kind === "code" || a.kind === "approve" || paymentCode) {
      if (
        !token ||
        (paymentCode
          ? !gateway ||
            ![
              "Payment pending",
              "Change requested",
              "Sent",
              "Replied",
            ].includes(f.stage)
          : f.stage !== "Ready to approve") ||
        !f.proposal
      )
        return reply({}, 403);
      if (a.kind === "code" || a.kind === "payCode") {
        if (
          (await limited("code:" + pid, 2)) ||
          (await limited("mail:" + p.client_email, 3))
        )
          return reply({}, 429);
        send = String(randomInt(100000, 1000000));
        otp = { digest: sign(send), tries: 0, expires: now + 600000 };
        next = { ...f, revision: f.revision + 1 };
      } else if (
        !otp ||
        otp.tries >= 5 ||
        otp.expires < now ||
        otp.digest !== sign(a.code)
      ) {
        if (otp) otp.tries++;
        operation = "invalid";
        next = { ...f, revision: f.revision + 1 };
      } else if (a.kind === "pay") {
        if (!gateway) return reply({}, 503);
        next = structuredClone(f);
        const prior = active(next),
          t = f.proposal.advance;
        const reserve = async () => {
          const { data: ok } = await db
            .rpc("write_flow", {
              pid,
              expected,
              payload: { ...f, revision: expected + 1 },
              digest,
              otp: null,
              topics: scope(identity, f).open,
              operation: "code",
            })
            .throwOnError();
          if (!ok) return false;
          expected++;
          return true;
        };
        if (a.mode === "checkout") {
          if (
            !t ||
            !f.offer ||
            f.stage !== "Payment pending" ||
            (prior &&
              (prior.offer !== f.offer || prior.captured || prior.signed))
          )
            return reply({}, 422);
          if (!(await reserve())) return reply({}, 409);
          const oid =
            prior?.order ||
            (await order(
              t,
              hash(pid + ":" + f.offer + ":" + (f.payments?.length || 0)).slice(
                0,
                36,
              ),
            ));
          if (!prior)
            (next.payments ??= []).push({
              order: oid,
              terms: t,
              original: f.proposal,
              offer: f.offer,
              created: new Date().toISOString(),
              history: [{ kind: "pending", at: new Date().toISOString() }],
            });
          checkout = {
            key: gateway.id,
            order_id: oid,
            amount: t.units,
            currency: t.currency,
            name: t.developer,
            description: t.covers,
          };
        } else if (a.mode === "agree") {
          if (
            !prior ||
            !f.offer ||
            f.stage !== "Payment pending" ||
            !canAgree(f, prior)
          )
            return reply({}, 422);
          prior.offer = f.offer;
          log(prior, "agreed");
          sync(next);
        } else {
          if (
            !prior ||
            !prior.captured ||
            prior.refund ||
            !(
              ["Change requested", "Sent", "Replied"].includes(f.stage) ||
              prior.offer !== f.offer
            )
          )
            return reply({}, 422);
          if (!(await reserve())) return reply({}, 409);
          const rid = await refund(prior);
          record(next, prior.order, {
            kind: "refunding",
            id: prior.captured,
            refund: rid,
          });
        }
        next.revision = expected + 1;
        otp = null;
      } else {
        try {
          next = advance(f, identity, "client", a, true);
        } catch {
          return reply({}, 422);
        }
        otp = null;
      }
    } else {
      try {
        if (a.kind === "round" && a.picture) {
          if (token || a.categories.length !== 1) return reply({}, 403);
          const { data: pin } = await db
            .from("annotations")
            .select("note,attachments!inner(project_id)")
            .eq("attachments.project_id", pid)
            .eq("attachment_id", a.picture.id)
            .eq("n", a.picture.n)
            .maybeSingle()
            .throwOnError();
          if (!pin || pin.note !== a.picture.note) return reply({}, 422);
        }
        next = advance(f, identity, token ? "client" : "owner", a);
      } catch {
        return reply({}, 422);
      }
      if (a.kind === "link") {
        const raw = randomBytes(32).toString("base64url");
        digest = hash(raw);
        link = origin + "/client#" + raw;
      }
      if (a.kind === "revoke") digest = null;
      if (["link", "revoke", "change", "propose"].includes(a.kind)) otp = null;
    }
    const { data: ok } = await db
      .rpc("write_flow", {
        pid,
        expected,
        payload: next,
        digest,
        otp,
        topics: scope(identity, next).open,
        operation,
      })
      .throwOnError();
    if (!ok) return reply({}, 409);
    if (send)
      try {
        if (paymentCode) {
          const t = words[identity.language];
          await deliver(
            p.client_email,
            "BriefReady · " + t.title,
            t.mail.replace("{code}", send),
          );
        } else await mail(p.client_email, send, identity);
      } catch {
        return reply({}, 502);
      }
    if (a.kind === "renew") return reply({ renew: true });
    if (operation === "invalid") return reply(view(next), 400);
    return reply({ ...view(next), link, checkout });
  } catch {
    return reply({}, 503);
  }
}

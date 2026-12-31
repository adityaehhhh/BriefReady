import { client } from "../session";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { command, type Session } from "../../workspace";
import { projectReview } from "../../projectReview";
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  APP_ORIGIN: origin,
} = process.env;
const google = process.env.ENABLE_GOOGLE === "true";
const cooldown = "br-email-pending";
const json = (value: Session, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  if (!origin || !url || !key) return json({ disabled: true }, 503);
  const params = new URL(req.url).searchParams;
  const code = params.get("code");
  function finish(status: "open" | "expired" | "browser" | "retry") {
    if (status !== "open") console.warn("Sign-in callback", status);
    return NextResponse.redirect(origin + "/?account=" + status, {
      status: 303,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  }
  if (!code) return finish(params.get("error_code") === "otp_expired" ? "expired" : "retry");
  try {
    const verifierWrites: Array<() => void> = [];
    const db = await client(verifierWrites);
    const flowId = params.get("sb_flow_id");
    const { data, error } = await db.auth.exchangeCodeForSession(
      code, flowId === null ? undefined : { flowId },
    );
    if (!error && data.session) {
      verifierWrites.forEach(write => write());
      (await cookies()).delete(cooldown);
      return finish("open");
    }
    if (error?.code === "pkce_code_verifier_not_found" || error?.code === "bad_code_verifier")
      return finish("browser");
    return finish(error?.status && error.status < 500 ? "expired" : "retry");
  } catch { return finish("retry"); }
}
export async function POST(req: Request) {
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && req.headers.get("origin") !== origin)
  )
    return json({}, 403);
  if (Number(req.headers.get("content-length")) > 300000) return json({}, 413);
  const parsed = command.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({}, 400);
  const data = parsed.data;
  if (!url || !key || !origin)
    return json({ disabled: true }, data.action === "session" ? 200 : 503);
  try {
    // All tabs share a PKCE verifier. Avoid starting another provider flow
    // while a newly issued email is in flight. Provider limits still apply.
    if (data.action === "login" && (await cookies()).has(cooldown)) {
      const response = json({}, 429);
      response.headers.set("Retry-After", "60");
      return response;
    }
    const verifierWrites: Array<() => void> = [];
    const db = await client(data.action === "login" ? verifierWrites : undefined),
      auth = db.auth;
    const redirectTo = origin + "/api/account";
    if (data.action === "login") {
      const { error } = await auth.signInWithOtp({
        email: data.email,
        options: {
          emailRedirectTo:
            redirectTo +
            (data.language === "English" ? "" : "?lang=" + data.language),
        },
      });
      if (!error) {
        verifierWrites.forEach(write => write());
        (await cookies()).set(cooldown, "1", {
          httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax",
          path: "/", maxAge: 60,
        });
      }
      return json({}, error ? (error.status === 429 ? 429 : 400) : 200);
    }
    if (data.action === "google" && google) {
      const { data: result, error } = await auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      return error ? json({}, 400) : json({ redirect: result.url });
    }
    if (data.action === "logout") {
      const { error } = await auth.signOut({ scope: "local" });
      return json({ google }, error ? 400 : 200);
    }
    const {
      data: { user },
      error,
    } = await auth.getUser();
    if (error || !user?.email_confirmed_at)
      return data.action === "session" &&
        (!error ||
          error.name === "AuthSessionMissingError" ||
          error.status === 401 ||
          error.status === 403)
        ? json({ google })
        : json({}, 401);
    const uid = user.id;
    const factor = user.factors?.find((f) => f.status === "verified");
    if (data.action === "verify") {
      const { error } = await auth.mfa.challengeAndVerify({
        factorId: data.id,
        code: data.code,
      });
      if (error) return json({}, 400);
    } else if (factor) {
      const { data: level } = await auth.mfa.getAuthenticatorAssuranceLevel();
      if (level?.currentLevel !== "aal2")
        return data.action === "session"
          ? json({ factor: factor.id })
          : json({}, 403);
    }
    if (data.action === "enroll" && !factor) {
      for (const f of user.factors || [])
        if (f.status === "unverified")
          await auth.mfa.unenroll({ factorId: f.id });
      const { data: setup, error } = await auth.mfa.enroll({
        factorType: "totp",
      });
      return error
        ? json({}, 400)
        : json({ secret: setup.totp.secret, factor: setup.id });
    }
    let created: string | undefined;
    switch (data.action) {
      case "session":
      case "verify":
        break;
      case "language": {
        const profile = await db
          .from("profiles")
          .select("id")
          .eq("id", uid)
          .maybeSingle()
          .throwOnError();
        if (profile.data)
          await db
            .from("profiles")
            .update({ language: data.language })
            .eq("id", uid)
            .throwOnError();
        else
          await db
            .from("profiles")
            .insert({ language: data.language })
            .throwOnError();
        break;
      }
      case "create": {
        const { action, ...fields } = data;
        const { data: row } = await db
          .from("projects")
          .insert(fields)
          .select("id")
          .single()
          .throwOnError();
        created = row.id;
        break;
      }
      case "save":
      case "delete":
      case "close": {
        const table = db.from("projects");
        const write =
          data.action === "delete"
            ? table.delete()
            : table.update(
                data.action === "close"
                  ? { status: "Closed" }
                  : { edits: data.edits },
              );
        const { data: rows } = await write
          .eq("owner_id", uid)
          .eq("id", data.id)
          .eq("revision", data.revision)
          .select("id")
          .throwOnError();
        if (!rows.length) return json({}, 409);
        break;
      }
      case "invite": {
        await db
          .from("projects")
          .select("id")
          .eq("id", data.id)
          .eq("owner_id", uid)
          .eq("status", "Draft")
          .single()
          .throwOnError();
        await db
          .from("project_members")
          .insert({ project_id: data.id, email: data.email })
          .throwOnError();
        break;
      }
      case "remove": {
        const { data: m } = await db
          .from("project_members")
          .select("project_id")
          .eq("id", data.id)
          .single()
          .throwOnError();
        await db
          .from("projects")
          .select("id")
          .eq("id", m.project_id)
          .eq("owner_id", uid)
          .single()
          .throwOnError();
        await db
          .from("project_members")
          .delete()
          .eq("id", data.id)
          .select("id")
          .single()
          .throwOnError();
        break;
      }
      case "accept":
        await db
          .from("project_members")
          .update({ member_id: uid })
          .eq("id", data.id)
          .is("member_id", null)
          .select("id")
          .single()
          .throwOnError();
        break;
      case "comment":
      case "tick": {
        const { data: p } = await db
          .from("projects")
          .select("request,open_topics,accepted_replies")
          .eq("id", data.id)
          .eq("status", "Draft")
          .single()
          .throwOnError();
        if (data.action === "comment")
          await db
            .from("comments")
            .insert({ project_id: data.id, body: data.body })
            .throwOnError();
        else {
          if (
            !projectReview(p).items.some(
              (i) => i.category === data.category && i.status === "confirmed",
            )
          )
            return json({}, 400);
          if (data.checked)
            await db
              .from("checks")
              .insert({ project_id: data.id, category: data.category })
              .throwOnError();
          else
            await db
              .from("checks")
              .delete()
              .eq("project_id", data.id)
              .eq("category", data.category)
              .throwOnError();
        }
        break;
      }
      default:
        return json({}, 400);
    }
    const [profile, projects, pending] = await Promise.all([
      db
        .from("profiles")
        .select("language")
        .eq("id", uid)
        .maybeSingle()
        .throwOnError(),
      db
        .from("projects")
        .select("*,project_members(*),comments(*),checks(*)")
        .order("updated_at", { ascending: false })
        .throwOnError(),
      db
        .from("project_members")
        .select("*")
        .eq("email", user.email!.toLowerCase())
        .is("member_id", null)
        .throwOnError(),
    ]);
    return json({
      user: uid,
      email: user.email,
      secured: !!factor || data.action === "verify",
      language: profile.data?.language,
      projects: projects.data,
      pending: pending.data,
      created,
    });
  } catch {
    return json({}, 400);
  }
}

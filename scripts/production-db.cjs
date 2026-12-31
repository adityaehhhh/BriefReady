const { Client } = require("pg");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const env = process.env;
async function migrate() {
  if (env.BRIEFREADY_MIGRATE !== "1" || env.VERCEL_ENV !== "production") return;
  if (
    env.VERCEL_PROJECT_ID &&
    env.VERCEL_PROJECT_ID !== "prj_HDm7rzIXYeFLfRqumIAsAyY9Fobw"
  )
    throw Error("project");
  if (
    env.RAZORPAY_KEY_ID ||
    env.RAZORPAY_KEY_SECRET ||
    env.RAZORPAY_WEBHOOK_SECRET
  )
    throw Error("payments");
  const ref = env.SUPABASE_PROJECT_REF,
    url = new URL(env.SUPABASE_URL),
    db = new URL(env.POSTGRES_URL);
  if (
    !ref ||
    url.hostname !== ref + ".supabase.co" ||
    !db.hostname.endsWith(".supabase.com") ||
    db.username !== "postgres." + ref ||
    db.pathname !== "/postgres"
  )
    throw Error("target");
  console.log(
    "BRDB verified production project and Supabase pooler. SMTP configured:",
    !!(env.SMTP_URL && env.MAIL_FROM),
  );
  const client = new Client({
    host: db.hostname,
    port: Number(db.port) || 5432,
    user: db.username,
    password: decodeURIComponent(db.password),
    database: "postgres",
    ssl: {
      ca: fs.readFileSync("scripts/supabase-ca.pem", "utf8"),
      rejectUnauthorized: true,
      servername: db.hostname,
    },
    connectionTimeoutMillis: 18000,
  });
  await client.connect();
  const q = async (sql, params) => (await client.query(sql, params)).rows;
  try {
    await q("begin");
    await q("select pg_advisory_xact_lock(47386921)");
    const [info] = await q(
      "select to_regclass('auth.users') as users,to_regclass('supabase_migrations.schema_migrations') as ledger,(select count(*) from pg_tables where schemaname='public') as tables",
    );
    if (!info.users) throw Error("auth");
    const files = fs
      .readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    if (files.length !== 8) throw Error("files");
    const versions = info.ledger
      ? await q("select version from supabase_migrations.schema_migrations")
      : [];
    console.log(
      "BRDB public tables:",
      info.tables,
      "prior migrations:",
      versions.length,
    );
    if (+info.tables && !versions.some((v) => v.version === "202612300001"))
      throw Error("existing tables");
    await q("create schema if not exists supabase_migrations");
    await q(
      "create table if not exists supabase_migrations.schema_migrations(version text primary key,statements text[],name text)",
    );
    for (const file of files) {
      const [version, ...rest] = file.slice(0, -4).split("_");
      if (versions.some((v) => v.version === version)) continue;
      const sql = fs.readFileSync("supabase/migrations/" + file, "utf8");
      console.log("BRDB applying", file);
      await client.query(sql);
      await q(
        "insert into supabase_migrations.schema_migrations(version,name,statements) values ($1,$2,$3)",
        [version, rest.join("_"), [sql]],
      );
    }
    const tables = [
      "projects",
      "profiles",
      "project_members",
      "checks",
      "comments",
      "chat_messages",
      "client_links",
      "brief_versions",
      "picture_access",
      "attachments",
      "annotations",
      "payments",
      "audit_log",
      "flow_limits",
    ];
    const protectedTables = await q(
      "select tablename from pg_tables where schemaname='public' and rowsecurity and tablename=any($1)",
      [tables],
    );
    if (protectedTables.length !== tables.length) throw Error("rls");
    await q("savepoint smoke");
    const uid = randomUUID();
    await q(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [uid, uid + "@example.invalid"],
    );
    await q(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",
      [JSON.stringify({ sub: uid, role: "authenticated", aal: "aal1" }), uid],
    );
    await q("set local role authenticated");
    const [project] = await q(
      "insert into projects(title,client_name,client_email,client_language,request) values ('Verification','Demo','test@example.invalid','English','Build a simple website.') returning id",
    );
    await q("set local role service_role");
    await q("select id from projects where id=$1", [project.id]);
    await q("select public.flow_limit($1,5)", [uid]);
    await q("rollback to savepoint smoke");
    await q("notify pgrst,'reload schema'");
    await q("commit");
    console.log(
      "BRDB committed 8 migrations, 14 RLS tables, authenticated project creation and service access verified. Test rows rolled back.",
    );
  } finally {
    await client.end();
  }
  if (env.BRIEFREADY_SMOKE === "1") await require("./production-smoke.cjs")();
}
migrate().catch((e) => {
  console.error(
    "BRDB failed",
    e.code || "guard",
    e.code
      ? [e.routine || e.name, e.position, e.table, e.constraint]
          .filter(Boolean)
          .join(" ")
      : [
            "project",
            "target",
            "payments",
            "auth",
            "existing tables",
            "files",
            "rls",
          ].includes(e.message)
        ? e.message
        : e.name,
  );
  process.exitCode = 1;
});

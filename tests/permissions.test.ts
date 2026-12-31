import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { it, expect, beforeAll, afterAll } from "vitest";
const db = new PGlite();
const id = (n: number) => "10000000-0000-4000-8000-00000000000" + n;
const asUser = (n: number) =>
  db.exec("set role authenticated; set app.uid='" + id(n) + "'");
const sql = async (q: string) => (await db.query(q)).rows;
beforeAll(async () => {
  await db.exec(`
 create role authenticated; create role anon; create role service_role;
 create schema auth;
 grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('aal',current_setting('app.aal',true)) $$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table auth.mfa_factors(user_id uuid,status text);
 insert into auth.users values ('${id(1)}','owner@test.dev',now()),('${id(2)}','team@test.dev',now()),('${id(3)}','other@test.dev',now()),('${id(4)}','fake@test.dev',null);
 `);
  await db.exec(
    readFileSync("supabase/migrations/202612300001_workspace.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/202612300002_close_invites.sql", "utf8"),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/202612300003_client_workflow.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/202612300004_accepted_replies.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync("supabase/migrations/202612300005_languages.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/202612300006_chat.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/202612300007_pictures.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/202612300008_payments.sql", "utf8"),
  );
}, 30000);
afterAll(() => db.close());
const create =
  "insert into projects(title,client_name,client_email,client_language,request) values('Design','Ada','ada@test.dev','English','Build a website.')";
it("blocks direct token, OTP and locked version access even for authenticated users", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    for (const table of [
      "payments",
      "picture_access",
      "attachments",
      "annotations",
      "client_links",
      "brief_versions",
      "flow_limits",
    ]) {
      await expect(sql("select * from " + table)).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      sql("select write_flow(null,0,'{}',null,null,null,'approve')"),
    ).rejects.toThrow(/permission denied/);
  }
  await db.exec("reset role");
});
it("rejects anonymous and unverified writes", async () => {
  await db.exec("set role anon");
  await expect(sql("select * from projects")).rejects.toThrow(
    /permission denied/,
  );
  await asUser(4);
  await expect(sql(create)).rejects.toThrow(/row-level/);
});
it("isolates private profiles and rejects stale saves and forged ownership", async () => {
  await asUser(1);
  await sql("insert into profiles(language) values('English')");
  await sql(create);
  expect(
    await sql(
      "update projects set edits='{}' where revision=1 returning revision",
    ),
  ).toEqual([{ revision: 2 }]);
  expect(
    await sql(
      "update projects set edits='{}' where revision=1 returning revision",
    ),
  ).toEqual([]);
  await asUser(3);
  expect(await sql("select * from projects")).toEqual([]);
  expect(await sql("select * from profiles")).toEqual([]);
  await expect(sql("update projects set owner_id=auth.uid()")).rejects.toThrow(
    /permission/,
  );
});
let project: string;
it("binds pending invitations to verified email and requires acceptance", async () => {
  await asUser(1);
  project = (await db.query<{ id: string }>("select id from projects")).rows[0]
    .id;
  await sql(
    "insert into project_members(project_id,email) select id,'team@test.dev' from projects",
  );
  await asUser(3);
  expect(
    await sql("update project_members set member_id=auth.uid() returning id"),
  ).toEqual([]);
  await expect(
    sql(
      "insert into project_members(project_id,email) values('" +
        project +
        "','other@test.dev')",
    ),
  ).rejects.toThrow(/row-level/);
  await asUser(2);
  expect(await sql("select * from projects")).toEqual([]);
  await sql("update project_members set member_id=auth.uid()");
  expect(await sql("select * from projects")).toHaveLength(1);
});
it("allows comments and ticks but blocks teammate edits and deletions", async () => {
  await sql(
    "insert into comments(project_id,body) select id,'Ready' from projects",
  );
  await sql("insert into checks select id,12 from projects");
  expect(await sql("update projects set status='Closed' returning id")).toEqual(
    [],
  );
  expect(await sql("delete from projects returning id")).toEqual([]);
  await asUser(3);
  for (const name of ["checks", "comments", "project_members"])
    expect(await sql("select * from " + name)).toEqual([]);
  await asUser(1);
  expect(await sql("select body from comments")).toEqual([{ body: "Ready" }]);
  await db.exec(
    "reset role; insert into chat_messages(project_id,member_id,prompt,answer,language) select id,owner_id,'owner','{}','English' from projects; insert into chat_messages(project_id,member_id,prompt,answer,language) select id,null,'client','{}','English' from projects; insert into chat_messages(project_id,member_id,prompt,answer,language) select id,'" +
      id(2) +
      "','teammate','{}','English' from projects",
  );
  await asUser(2);
  expect(await sql("select prompt from chat_messages")).toEqual([
    { prompt: "teammate" },
  ]);
  await expect(sql("update chat_messages set answer='{}'")).rejects.toThrow(
    /permission denied/,
  );
  await asUser(1);
  expect(await sql("select prompt from chat_messages")).toEqual([
    { prompt: "owner" },
  ]);
  await sql("delete from project_members");
  await asUser(2);
  expect(await sql("select * from chat_messages")).toEqual([]);
  expect(await sql("select * from projects")).toEqual([]);
  expect(await sql("select * from comments")).toEqual([]);
});
it("requires second factor for enrolled users even on direct database access", async () => {
  await db.exec(
    "reset role; insert into auth.mfa_factors values('" +
      id(1) +
      "','verified')",
  );
  await asUser(1);
  expect(await sql("select * from projects")).toEqual([]);
  await db.exec("set app.aal='aal2'");
  expect(await sql("select * from projects")).toHaveLength(1);
});
it("rejects invented status transitions and locks closed projects", async () => {
  await expect(sql("update projects set status='Approved'")).rejects.toThrow(
    /check constraint/,
  );
  await sql(
    "insert into project_members(project_id,email) select id,'pending@test.dev' from projects",
  );
  await sql("update projects set status='Closed'");
  expect(await sql("select * from project_members")).toEqual([]);
  expect(await sql("update projects set status='Draft' returning id")).toEqual(
    [],
  );
  await expect(
    sql("insert into checks select id,1 from projects"),
  ).rejects.toThrow(/row-level/);
  await sql("delete from projects");
  await db.exec("reset role");
  expect(await sql("select * from comments")).toEqual([]);
  expect(await sql("select * from chat_messages")).toEqual([]);
  expect((await sql("select * from audit_log")).length).toBeGreaterThan(4);
});
it("enforces picture limits in the database and cascades deletion", async () => {
  await asUser(1);
  const [{ id: pid }] = (await sql(create + " returning id")) as {
    id: string;
  }[];
  await db.exec("reset role");
  await sql(
    "insert into picture_access values('" +
      pid +
      "','digest','proof',9999999999999,true)",
  );
  const save = (r: number) =>
    sql(
      "select save_picture('" +
        pid +
        "'," +
        r +
        ",'digest','proof','pixel','[{\"x\":10,\"y\":20,\"note\":\"here\"}]') as ok",
    );
  for (let r = 1; r <= 5; r++) {
    const state = JSON.stringify({
      stage: "Sent",
      expires: 9999999999999,
      rounds: Array(r).fill({}),
    });
    await sql(
      "insert into client_links(project_id,token_hash,state) values('" +
        pid +
        "','digest','" +
        state +
        "') on conflict(project_id) do update set state=excluded.state",
    );
    for (let i = 0; i < 6; i++)
      expect(await save(r)).toEqual([{ ok: i < 5 && r <= 4 }]);
  }
  expect(await sql("select * from annotations")).toHaveLength(20);
  await sql("delete from projects where id='" + pid + "'");
  expect(await sql("select * from annotations")).toEqual([]);
  expect(await sql("select * from attachments")).toEqual([]);
});

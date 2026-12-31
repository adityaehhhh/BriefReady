const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");
const { randomUUID } = require("node:crypto");
module.exports = async function smoke() {
  const base = "https://briefready-phase1-adityaehhhh.vercel.app";
  const e = process.env;
  if (e.APP_ORIGIN !== base) throw Error("origin");
  const admin = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = "briefready-" + randomUUID() + "@example.com";
  // Explicit opt-in only. Never direct test codes to a project contact.
  const mailTest = e.BRIEFREADY_TEST_SENDER === "1";
  const recipient = mailTest ? e.MAIL_FROM?.match(/<([^<>]+)>$/)?.[1] : email;
  if (!recipient || (mailTest && !e.SMTP_URL)) throw Error("mail settings");
  const jar = new Map();
  const auth = createServerClient(e.SUPABASE_URL, e.SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: (items) =>
        items.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  let step = "temp-account",
    uid;
  async function post(path, data, owner = true, status = 200) {
    step = path + "." + String(data.action?.kind || data.action || "read");
    const headers = { "Content-Type": "application/json", Origin: base };
    if (owner)
      headers.Cookie = Array.from(
        jar,
        ([name, value]) => name + "=" + value,
      ).join("; ");
    const res = await fetch(base + "/api/" + path, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (res.status !== status) {
      console.log("BRTEST unexpected status", step, res.status);
      throw Error("status");
    }
    return res.json();
  }
  try {
    const created = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (!created.data.user) throw Error("create");
    uid = created.data.user.id;
    step = "redirect";
    const redirectTo = base + "/api/account";
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo },
    });
    if (error) throw Error("generate");
    console.log(
      "BRTEST public login redirect matched:",
      data.properties.redirect_to === redirectTo,
    );
    step = "session";
    const verified = await auth.auth.verifyOtp({
      type: "email",
      token_hash: data.properties.hashed_token,
    });
    if (verified.data.user?.id !== uid) throw Error("verify");
    const { created: id } = await post("account", {
      action: "create",
      title: "Temporary production verification",
      request: "Build a website with a modern design.",
      client_name: "Test",
      client_email: recipient,
      client_language: "English",
      edits: {},
    });
    const session = await post("account", { action: "session" });
    if (!session.projects.some((p) => p.id === id)) throw Error("dashboard");
    console.log("BRTEST dashboard create and read OK");
    let revision = 0,
      token;
    async function flow(action, owner = true) {
      const r = await post(
        "flow",
        { ...(owner ? { id } : { token }), revision, action },
        owner,
      );
      if (r.paymentsEnabled !== false) throw Error("payments");
      revision = r.flow.revision;
      return r;
    }
    token = (await flow({ kind: "link" })).link.split("#")[1];
    await flow({ kind: "round", categories: [5] });
    await flow({ kind: "read" }, false);
    await flow(
      {
        kind: "draft",
        index: 0,
        option: "other",
        text: "Use rounded buttons.",
      },
      false,
    );
    await flow({ kind: "submit", index: 0 }, false);
    await flow({ kind: "accept", index: 0 });
    console.log("BRTEST client round, reply, owner review OK");
    await post("chat", {
      id,
      language: "English",
      prompt: "What did the client reply?",
    });
    await post(
      "chat",
      { token, language: "Hindi", prompt: "सवाल समझाएँ" },
      false,
    );
    const history = await post("chat", { id, language: "English" });
    if (history.messages.length !== 1) throw Error("isolation");
    await post("pictures", { id, action: "list" });
    await post("pictures", { token, action: "list" }, false, 401);
    if (mailTest) {
      await post("pictures", { token, action: "code" }, false);
      console.log("BRTEST picture email accepted by SMTP");
    }
    await flow({
      kind: "propose",
      deliverables: "Homepage",
      exclusions: "Hosting",
      amount: "INR 4000",
      terms: "Example",
    });
    if (mailTest) {
      await flow({ kind: "code" }, false);
      console.log("BRTEST approval email accepted by SMTP");
    }
    await flow({ kind: "change", reason: "New layout" }, false);
    await flow({ kind: "revoke" });
    await post("chat", { token, language: "English" }, false, 404);
    console.log(
      "BRTEST separate chat history, image access gate, proposal, changes, revocation, Razorpay disabled OK",
    );
  } catch (err) {
    console.log("BRTEST failed at", step);
    throw Error("smoke");
  } finally {
    if (uid) {
      const result = await admin.auth.admin.deleteUser(uid);
      if (result.error) {
        console.log("BRTEST cleanup failed");
        throw Error("cleanup");
      }
      console.log("BRTEST temporary account deleted");
    }
  }
};

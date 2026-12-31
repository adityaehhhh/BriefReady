const fs = require("fs"),
  ts = require("typescript");
function load(file) {
  const code = ts.transpileModule(
    fs.readFileSync("app/" + file + ".ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const result = {};
  new Function("exports", "require", code)(result, () => ({}));
  return result;
}
const { en } = load("en"),
  { english, hinglish } = load("accountText"),
  { eventText, stages } = load("flowLabels");
const { hg } = load("hg");
const { languages } = load("languages");
const chat = require("../app/chat/strings.json");
const explanations = require("../app/chat/explanations.json");
for (const lang of languages) {
  for (const key of Object.keys(chat.English))
    if (!chat[lang]?.[key]?.trim())
      throw Error("Missing chat string " + lang + ": " + key);
  if (
    explanations[lang]?.length !== en.cats.length ||
    explanations[lang].some((value) => !value.trim())
  )
    throw Error("Missing question explanations: " + lang);
}
const list = new Set([
  ...Object.values(en).flat(),
  ...Object.values(english),
  ...Object.keys(stages),
  ...Object.values(eventText).map((v) => v[0]),
]);
for (const file of [
  "app/Conversation.tsx",
  "app/Scope.tsx",
  "app/flowLabels.ts",
  "app/page.tsx",
  "app/SentenceTools.tsx",
  "app/api/flow/route.ts",
]) {
  const node = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  function walk(n) {
    if (
      ts.isCallExpression(n) &&
      ["t", "w", "client", "tr"].includes(n.expression.getText()) &&
      n.arguments[0] &&
      ts.isStringLiteral(n.arguments[0])
    )
      list.add(n.arguments[0].text);
    ts.forEachChild(n, walk);
  }
  walk(node);
}
for (const item of [
  "Try the live two-sided demo",
  "Read-only during client review. Accepted replies update this brief.",
  "Client rounds & approvals",
  "Use an existing template and brand colours",
  "Create custom layouts and a new visual identity",
  "The first milestone is a private preview",
  "The first milestone is a complete public launch",
  "One manual user flow",
  "Multiple roles and automated workflows",
  "One-time build cost only",
  "Build and ongoing support together",
  "One scrolling page",
  "Separate pages with navigation",
  "Minimum scope for the first release",
  "Full scope covering all use cases",
  "BriefReady approval code",
  "Your code is {code}. It expires in 10 minutes. Use it only to confirm the brief you reviewed.",
  "Sign in to BriefReady",
  "Open this link in the same browser to sign in. Ignore this message if you did not request it.",
  "Two readings",
  "Explain what you mean in your own words. You can also leave this undecided.",
  "Machine translation",
  "Sentence language",
  "Automatic",
  "Email",
  "Translation unavailable",
  "Translate",
  "Your sign-in link",
  "Original wording",
  "Please check the highlighted details.",
  "Page not found",
  "Back to home",
  "Please try again.",
  "Translation uses the selected provider and may miss personal details.",
  "Your answer can include an example.",
  "Project briefs",
])
  list.add(item);
for (const [source, target] of [
  [en, hg],
  [english, hinglish],
])
  for (const [key, value] of Object.entries(source)) {
    if (
      !target[key] ||
      (Array.isArray(value) && value.length !== target[key].length)
    )
      throw Error("Missing Hinglish: " + key);
  }
for (const locale of ["hi", "bn", "gu", "ta", "te", "ja"]) {
  const values = JSON.parse(
    fs.readFileSync("app/locales/" + locale + ".json", "utf8"),
  );
  for (const key of list)
    if (
      !values[key]?.trim() ||
      (key.includes("{code}") && !values[key].includes("{code}"))
    )
      throw Error("Missing " + locale + ": " + key);
}
const pictures = require("../app/pictures/words.json");
for (const l of languages)
  for (const k of Object.keys(pictures.English))
    if (
      !pictures[l]?.[k]?.trim() ||
      (k === "mail" && !pictures[l][k].includes("{code}"))
    )
      throw Error("Missing picture copy " + l + " " + k);
const payments = require("../app/payments/words.json");
for (const l of languages)
  for (const k of Object.keys(payments.English))
    if (
      !payments[l]?.[k]?.trim() ||
      (k === "mail" && !payments[l][k].includes("{code}"))
    )
      throw Error("Missing payment copy " + l + " " + k);

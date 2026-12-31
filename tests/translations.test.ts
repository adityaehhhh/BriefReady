import { it, expect, vi, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { advance, initial, type Identity } from "../app/flow";
import { analyze } from "../app/core";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("build guard rejects a missing Japanese approval string without changing the catalog", () => {
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `
 const fs=require('fs'),read=fs.readFileSync;
 fs.readFileSync=function(path,...args){
 const data=read.call(fs,path,...args)
 if(path==='app/locales/ja.json'){const j=JSON.parse(data);delete j['Confirm brief'];return JSON.stringify(j)}
 return data
 }
 require('./scripts/catalog.cjs')`,
    ],
    { encoding: "utf8" },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("Missing ja: Confirm brief");
});
it("language override changes matching but preserves source text and line numbers", () => {
  const raw = "お問い合わせフォームを設置してください。Budget ₹5000.";
  const a = analyze(raw),
    b = analyze(raw, [], { 1: "English" });
  expect(a.lines).toEqual(b.lines);
  expect(a.items.find((i) => i.category === 3)?.line).toBe(1);
  expect(b.items.find((i) => i.category === 3)?.line).toBe(0);
  expect(b.items.find((i) => i.category === 7)?.line).toBe(2);
});
it("stores both versions with original wording selected at approval", () => {
  const id: Identity = {
    language: "Japanese",
    request: "Build a website.",
    name: "田中",
    title: "制作",
  };
  const f = advance(initial(), id, "owner", {
    kind: "propose",
    deliverables: "Website",
    amount: "₹5000",
    exclusions: "Hosting",
    terms: "After delivery",
  });
  f.proposal!.translation = {
    target: "Japanese",
    values: [
      "ウェブサイトを作成します。",
      "ウェブサイト",
      "ホスティング",
      "₹5000",
      "納品後",
    ],
  };
  const approved = advance(
    f,
    id,
    "client",
    { kind: "approve", language: "Hindi", code: "１２３４５６", ack: true },
    true,
  );
  expect(approved.versions[0].confirmedText).toBe("original");
  expect(approved.versions[0].scope.translation?.values[1]).toBe(
    "ウェブサイト",
  );
  expect(approved.versions[0].scope.deliverables).toBe("Website");
});
it("masks private numbers and refuses currency changes from a simulated provider", async () => {
  for (const key of ["AI_URL", "AI_KEY", "AI_MODEL", "AI_PROVIDER"])
    vi.stubEnv(key, key === "AI_URL" ? "https://example.invalid" : "test");
  const { translate } = await import("../app/api/translation");
  const api = vi.fn().mockResolvedValue({
    json: async () => ({
      choices: [{ message: { content: '["電話 ********** $400"]' } }],
    }),
  });
  vi.stubGlobal("fetch", api);
  await expect(
    translate(["Call 9876543210 ₹400"], "Japanese"),
  ).rejects.toThrow();
  expect(api.mock.calls[0][1].body).not.toContain("9876543210");
});

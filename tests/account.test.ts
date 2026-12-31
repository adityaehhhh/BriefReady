import { it, expect } from "vitest";
import { command } from "../app/workspace";
import { POST } from "../app/api/account/route";
it("does not allow a browser to supply an owner or a confirmation", () => {
  const record = command.parse({
    action: "create",
    title: "Site",
    client_name: "Ada",
    client_email: "ada@test.dev",
    client_language: "English",
    request: "Site please",
    edits: {},
    owner_id: "spoof",
    status: "Approved",
    items: [{ status: "confirmed" }],
  });
  expect(record).not.toHaveProperty("owner_id");
  expect(record).not.toHaveProperty("items");
  expect(record).not.toHaveProperty("status");
  expect(command.safeParse({ action: "approve" }).success).toBe(false);
});
it("requires a positive revision to save", () => {
  expect(
    command.safeParse({ action: "save", id: crypto.randomUUID(), edits: {} })
      .success,
  ).toBe(false);
});
it("rejects cross-site requests before authentication", async () => {
  const res = await POST(
    new Request("http://localhost/api/account", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "cross-site",
      },
      body: '{"action":"logout"}',
    }),
  );
  expect(res.status).toBe(403);
});

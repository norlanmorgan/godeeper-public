import { describe, expect, it, vi } from "vitest";

const USER_ID = "70000000-0000-4000-8000-000000000007";

vi.mock("../../src/middleware/auth", () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set("user", {
      id: USER_ID,
      email: "upload-sign@godeeper.local",
      display_name: null,
      membership: "pro",
      api_key_enc: null,
      api_provider: null,
    });
    await next();
  },
}));

import { app } from "../../src/app";

describe("image signing", () => {
  it("ignores paths that do not belong to the current user", async () => {
    const response = await app.request("/upload/sign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paths: ["other-user/secret.jpg", "../escape.jpg"] }),
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { urls: Record<string, string> };
    expect(body.urls).toEqual({});
  });
});

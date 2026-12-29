import { generateKeyPairSync, createVerify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend we are the live site (the module stays silent on localhost and previews).
vi.mock("@/lib/seo", () => ({
  SITE_URL: "https://www.looso.et",
  absoluteUrl: (p: string) => `https://www.looso.et${p}`,
}));

const ENV = ["GOOGLE_INDEXING_CLIENT_EMAIL", "GOOGLE_INDEXING_PRIVATE_KEY", "INDEXNOW_KEY"] as const;

describe("search engine notifications for jobs", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules(); // fresh token cache per test
    for (const k of ENV) delete process.env[k];
    fetchMock = vi.fn(async (url: string) => {
      if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of ENV) delete process.env[k];
  });

  it("sends nothing until the keys are configured", async () => {
    const { announceJob } = await import("@/lib/search-indexing");
    announceJob("job1", "updated");
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts only valid IndexNow keys", async () => {
    const { indexNowKey } = await import("@/lib/search-indexing");
    process.env.INDEXNOW_KEY = "short";
    expect(indexNowKey()).toBeUndefined();
    process.env.INDEXNOW_KEY = '"a1b2c3d4-e5f6-7890"';
    expect(indexNowKey()).toBe("a1b2c3d4-e5f6-7890");
  });

  it("pings IndexNow with the job URL and key location", async () => {
    process.env.INDEXNOW_KEY = "a1b2c3d4e5f67890";
    const { announceJob } = await import("@/lib/search-indexing");
    announceJob("job1", "updated");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(JSON.parse(init.body)).toEqual({
      host: "www.looso.et",
      key: "a1b2c3d4e5f67890",
      keyLocation: "https://www.looso.et/indexnow-key.txt",
      urlList: ["https://www.looso.et/jobs/job1"],
    });
  });

  it("signs a valid Google service-account token and reports removed jobs as URL_DELETED", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    process.env.GOOGLE_INDEXING_CLIENT_EMAIL = "indexer@looso.iam.gserviceaccount.com";
    // Stored the way hosts usually keep it: one line with literal \n.
    process.env.GOOGLE_INDEXING_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n");
    const { announceJob } = await import("@/lib/search-indexing");
    announceJob("job9", "removed");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]!;
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    const jwt = new URLSearchParams(tokenInit.body).get("assertion")!;
    const [h, c, sig] = jwt.split(".");
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(sig!, "base64url"))).toBe(true);
    const claims = JSON.parse(Buffer.from(c!, "base64url").toString());
    expect(claims).toMatchObject({ iss: "indexer@looso.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/indexing", aud: "https://oauth2.googleapis.com/token" });

    const [publishUrl, publishInit] = fetchMock.mock.calls[1]!;
    expect(publishUrl).toBe("https://indexing.googleapis.com/v3/urlNotifications:publish");
    expect(publishInit.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(publishInit.body)).toEqual({ url: "https://www.looso.et/jobs/job9", type: "URL_DELETED" });
  });
});

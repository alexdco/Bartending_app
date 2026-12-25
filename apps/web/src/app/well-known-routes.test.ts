import { afterEach, describe, expect, it, vi } from "vitest";

// Spec 0105 AC-4: the association files are full JSON or 404, never a
// partial body. The test sits here because the vitest glob skips dot folders.

const ids = vi.hoisted(() => ({
  teamId: null as string | null,
  fingerprints: [] as string[],
}));

vi.mock("@bartendingapp/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@bartendingapp/shared")>();
  return {
    ...actual,
    get APPLE_TEAM_ID() {
      return ids.teamId;
    },
    get ANDROID_CERT_FINGERPRINTS() {
      return ids.fingerprints;
    },
  };
});

const { GET: getApple } = await import("./.well-known/apple-app-site-association/route");
const { GET: getAndroid } = await import("./.well-known/assetlinks.json/route");

const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

afterEach(() => {
  ids.teamId = null;
  ids.fingerprints = [];
});

describe("/.well-known association routes", () => {
  it("serve 404 while the IDs are unset (AC-4)", () => {
    expect(getApple().status).toBe(404);
    expect(getAndroid().status).toBe(404);
  });

  it("serve the Apple file as JSON once the Team ID is set (AC-4)", async () => {
    ids.teamId = "ABCDE12345";
    const response = getApple();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const body = await response.json();
    expect(body.applinks.details[0].appIDs).toEqual(["ABCDE12345.com.cocktailist.app"]);
    expect(body.applinks.details[0].components).toContainEqual({ "/": "/en/recipes/*" });
  });

  it("serve the Android file as JSON once a fingerprint is set (AC-4)", async () => {
    ids.fingerprints = [FINGERPRINT];
    const response = getAndroid();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const [statement] = await response.json();
    expect(statement.target.package_name).toBe("com.cocktailist.app");
    expect(statement.target.sha256_cert_fingerprints).toEqual([FINGERPRINT]);
  });
});

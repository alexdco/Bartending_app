import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SHARED_LINK_HOSTS, sharedAppLinkPathPrefixes } from "@bartendingapp/shared";

// Spec 0105 AC-12: app.json can't import TypeScript, so it repeats the shared
// link hosts and path prefixes as literals. This keeps them in step, and
// makes sure every build shares links on a host the app claims.

const MOBILE = fileURLToPath(new URL("../..", import.meta.url));

type IntentData = {
  readonly scheme?: string;
  readonly host?: string;
  readonly pathPrefix?: string;
};
type IntentFilter = {
  readonly action: string;
  readonly autoVerify?: boolean;
  readonly data: readonly IntentData[];
  readonly category: readonly string[];
};
type AppJson = {
  readonly expo: {
    readonly ios: { readonly associatedDomains?: readonly string[] };
    readonly android: { readonly intentFilters?: readonly IntentFilter[] };
  };
};
type EasJson = {
  readonly build: Record<string, { readonly env?: Record<string, string> }>;
};

const appJson = JSON.parse(readFileSync(`${MOBILE}app.json`, "utf8")) as AppJson;
const easJson = JSON.parse(readFileSync(`${MOBILE}eas.json`, "utf8")) as EasJson;

const sorted = (values: readonly string[]) => [...values].sort();

describe("app links config (spec 0105 AC-12)", () => {
  it("claims exactly the shared link hosts on iOS", () => {
    expect(sorted(appJson.expo.ios.associatedDomains ?? [])).toEqual(
      sorted(SHARED_LINK_HOSTS.map((host) => `applinks:${host}`)),
    );
  });

  const filters = appJson.expo.android.intentFilters ?? [];
  const appLinkFilters = filters.filter((filter) =>
    filter.data.some((data) => data.scheme === "https"),
  );

  it("has one verified https filter on Android", () => {
    expect(appLinkFilters).toHaveLength(1);
    const [filter] = appLinkFilters;
    expect(filter.action).toBe("VIEW");
    expect(filter.autoVerify).toBe(true);
    expect(sorted(filter.category)).toEqual(["BROWSABLE", "DEFAULT"]);
    expect(filter.data.every((data) => data.scheme === undefined || data.scheme === "https")).toBe(
      true,
    );
  });

  // Spec 0110 AC-16: the creator prefixes are claimed beside the recipe ones.
  it("claims exactly the shared link hosts, recipe and creator prefixes on Android", () => {
    const data = appLinkFilters.flatMap((filter) => filter.data);
    const hosts = data.flatMap((entry) => (entry.host ? [entry.host] : []));
    const prefixes = data.flatMap((entry) => (entry.pathPrefix ? [entry.pathPrefix] : []));
    expect(sorted(hosts)).toEqual(sorted(SHARED_LINK_HOSTS));
    expect(sorted(prefixes)).toEqual(sorted(sharedAppLinkPathPrefixes()));
    // No wildcard path that could over claim (AC-5).
    expect(data.some((entry) => "pathPattern" in entry || "path" in entry)).toBe(false);
  });

  it("shares links only on a host the app claims, in every EAS profile", () => {
    const shareHosts = Object.entries(easJson.build).flatMap(([, profile]) => {
      const siteUrl = profile.env?.EXPO_PUBLIC_SITE_URL;
      return siteUrl ? [new URL(siteUrl).host] : [];
    });
    expect(shareHosts.length).toBeGreaterThan(0);
    shareHosts.forEach((host) => expect(SHARED_LINK_HOSTS).toContain(host));
  });
});

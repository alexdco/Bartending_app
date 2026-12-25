import { describe, expect, it } from "vitest";
import { isAllowedRemoteImageUrl } from "./remote-image-patterns";

const BUCKET = "https://ctuzjhhpnkkhooneporu.supabase.co/storage/v1/object/public/recipe-images";

// covers: spec 0071 Key invariants (SSRF allowlist), AC-9
describe("isAllowedRemoteImageUrl", () => {
  it("allows TheCocktailDB photos on any path", () => {
    expect(
      isAllowedRemoteImageUrl("https://www.thecocktaildb.com/images/media/drink/abc.jpg"),
    ).toBe(true);
  });

  it("allows our recipe image bucket", () => {
    expect(isAllowedRemoteImageUrl(`${BUCKET}/hero/abc.webp`)).toBe(true);
  });

  it("refuses another path on the allowlisted Supabase host", () => {
    expect(
      isAllowedRemoteImageUrl(
        "https://ctuzjhhpnkkhooneporu.supabase.co/storage/v1/object/public/private/x.png",
      ),
    ).toBe(false);
  });

  it("refuses hosts outside the list, including look alikes", () => {
    expect(isAllowedRemoteImageUrl("https://example.com/a.jpg")).toBe(false);
    expect(isAllowedRemoteImageUrl("https://www.thecocktaildb.com.evil.test/a.jpg")).toBe(false);
    expect(isAllowedRemoteImageUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
  });

  it("refuses http, odd ports, credentials, and junk", () => {
    expect(isAllowedRemoteImageUrl("http://www.thecocktaildb.com/a.jpg")).toBe(false);
    expect(isAllowedRemoteImageUrl("https://www.thecocktaildb.com:8443/a.jpg")).toBe(false);
    expect(isAllowedRemoteImageUrl("https://user:pw@www.thecocktaildb.com/a.jpg")).toBe(false);
    expect(isAllowedRemoteImageUrl("not a url")).toBe(false);
  });
});

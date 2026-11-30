import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { loadRecipeCardPhoto, PHOTO_MAX_BYTES } from "./recipe-card-photo";

const COCKTAILDB = "https://www.thecocktaildb.com/images/media/drink/negroni.jpg";
const BUCKET =
  "https://ctuzjhhpnkkhooneporu.supabase.co/storage/v1/object/public/recipe-images/hero/n.webp";

const pixel = (format: "jpeg" | "png" | "webp") =>
  sharp({ create: { width: 2, height: 2, channels: 3, background: "#1e763b" } })
    .toFormat(format)
    .toBuffer();

function respond(body: BodyInit | null, type: string, status = 200) {
  return vi.fn(async () => new Response(body, { status, headers: { "content-type": type } }));
}

// covers: spec 0071 AC-8, AC-9, Key invariants
describe("loadRecipeCardPhoto", () => {
  it("passes a JPEG through as a data URI", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("jpeg")), "image/jpeg");
    const photo = await loadRecipeCardPhoto(COCKTAILDB, fetchImpl);
    expect(photo).toMatch(/^data:image\/jpeg;base64,/);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("converts a bucket WebP to JPEG", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("webp")), "image/webp");
    expect(await loadRecipeCardPhoto(BUCKET, fetchImpl)).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("gives the placeholder for a null imageUrl without fetching", async () => {
    const fetchImpl = respond(null, "image/jpeg");
    expect(await loadRecipeCardPhoto(null, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("gives the placeholder for a host outside the allowlist without fetching", async () => {
    const fetchImpl = respond(null, "image/jpeg");
    expect(await loadRecipeCardPhoto("https://example.com/hotlink.jpg", fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("gives the placeholder for a 404 photo", async () => {
    expect(await loadRecipeCardPhoto(COCKTAILDB, respond("nope", "text/html", 404))).toBeNull();
  });

  it("gives the placeholder for an unknown content type", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("png")), "image/gif");
    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
  });

  it("gives the placeholder for bytes that don't decode", async () => {
    expect(await loadRecipeCardPhoto(COCKTAILDB, respond("garbage", "image/png"))).toBeNull();
  });

  it("gives the placeholder for a body over the 5 MB cap", async () => {
    const big = new Uint8Array(PHOTO_MAX_BYTES + 1);
    expect(await loadRecipeCardPhoto(COCKTAILDB, respond(big, "image/jpeg"))).toBeNull();
  });

  it("gives the placeholder when the fetch fails or times out", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
  });
});

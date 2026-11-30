import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadRecipeCardPhoto, PHOTO_FETCH_TIMEOUT_MS, PHOTO_MAX_BYTES } from "./recipe-card-photo";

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

// covers: spec 0071 Key invariants (SSRF, timeout, size cap), AC-9
describe("loadRecipeCardPhoto fetch safety", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses redirects, so an allowlisted host can't bounce the fetch elsewhere", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("jpeg")), "image/jpeg");

    await loadRecipeCardPhoto(COCKTAILDB, fetchImpl);

    expect(fetchImpl).toHaveBeenCalledWith(
      COCKTAILDB,
      expect.objectContaining({ redirect: "error" }),
    );
  });

  it("aborts the fetch after 3 seconds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchImpl = respond(new Uint8Array(await pixel("jpeg")), "image/jpeg");

    await loadRecipeCardPhoto(COCKTAILDB, fetchImpl);

    expect(PHOTO_FETCH_TIMEOUT_MS).toBe(3000);
    expect(timeout).toHaveBeenCalledWith(3000);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBe(timeout.mock.results[0]?.value);
  });

  it("gives up on a declared size over 5 MB without reading the body", async () => {
    const pull = vi.fn();
    // highWaterMark 0: the stream pulls only when something reads it.
    const body = new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 });
    const fetchImpl = vi.fn(
      async () =>
        new Response(body, {
          headers: {
            "content-type": "image/jpeg",
            "content-length": String(PHOTO_MAX_BYTES + 1),
          },
        }),
    );

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
    expect(pull).not.toHaveBeenCalled();
  });

  it("stops a streamed body with no declared size once it passes 5 MB", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(chunk);
      },
    });
    const fetchImpl = vi.fn(
      async () => new Response(body, { headers: { "content-type": "image/jpeg" } }),
    );

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
    expect(sent).toBeLessThanOrEqual(7);
  });

  it("gives the placeholder for a 500 even when it claims to be an image", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("jpeg")), "image/jpeg", 500);

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
  });
});

// covers: spec 0071 AC-8, AC-9 (Value sourcing: photo bytes)
describe("loadRecipeCardPhoto content types", () => {
  it("keeps a PNG as PNG", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("png")), "image/png");

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toMatch(/^data:image\/png;base64,/);
  });

  it("reads the media type case insensitively and ignores parameters", async () => {
    const fetchImpl = respond(new Uint8Array(await pixel("jpeg")), "Image/JPEG; charset=binary");

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("gives the placeholder when there is no content type", async () => {
    const bytes = new Uint8Array(await pixel("jpeg"));
    const fetchImpl = vi.fn(async () => new Response(bytes, { headers: {} }));

    expect(await loadRecipeCardPhoto(COCKTAILDB, fetchImpl)).toBeNull();
  });

  it("passes JPEG bytes through unchanged", async () => {
    const bytes = await pixel("jpeg");
    const fetchImpl = respond(new Uint8Array(bytes), "image/jpeg");

    const photo = await loadRecipeCardPhoto(COCKTAILDB, fetchImpl);

    expect(photo).toBe(`data:image/jpeg;base64,${bytes.toString("base64")}`);
  });
});

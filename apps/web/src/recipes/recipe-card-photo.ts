import sharp from "sharp";
import { isAllowedRemoteImageUrl } from "../lib/remote-image-patterns";

// Spec 0071 AC-9 and Key invariants: the recipe card's photo, as a data URI
// the image renderer can draw, or null for the placeholder. It never throws:
// a disallowed host, a fetch error or timeout, a non 2xx response, an unknown
// content type, an oversized body, or a decode error all give null.

export const PHOTO_FETCH_TIMEOUT_MS = 3000;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Reads at most `limit` bytes, or null as soon as the body runs past it. */
async function readCapped(response: Response, limit: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) {
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** The content type without parameters, lowercased (`image/jpeg; q=1` → `image/jpeg`). */
function mediaType(response: Response): string {
  return (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
}

async function toDrawableDataUri(bytes: Uint8Array, type: string): Promise<string | null> {
  if (type === "image/jpeg" || type === "image/png") {
    // Throws on bytes that aren't really an image, so a corrupt photo gives
    // the placeholder here instead of failing the whole render later.
    await sharp(bytes).metadata();
    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  if (type === "image/webp") {
    // The image renderer can't draw WebP (our bucket's format, spec 0041).
    const jpeg = await sharp(bytes).jpeg({ quality: 85 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  }
  return null;
}

export async function loadRecipeCardPhoto(
  imageUrl: string | null,
  fetchImpl: Fetch = fetch,
): Promise<string | null> {
  if (!imageUrl || !isAllowedRemoteImageUrl(imageUrl)) {
    return null;
  }
  try {
    const response = await fetchImpl(imageUrl, {
      signal: AbortSignal.timeout(PHOTO_FETCH_TIMEOUT_MS),
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const type = mediaType(response);
    if (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp") {
      await response.body?.cancel();
      return null;
    }
    const bytes = await readCapped(response, PHOTO_MAX_BYTES);
    return bytes ? await toDrawableDataUri(bytes, type) : null;
  } catch {
    return null;
  }
}

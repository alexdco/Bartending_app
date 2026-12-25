import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS,
  signCommentPhotoUrls,
  withSignedCommentPhotoUrls,
  type CommentPhoto,
} from "./commentPhotos";

type SignedItem = { path: string | null; signedUrl: string; error: string | null };

function fakeClient(result: { data: SignedItem[] | null; error: unknown } | Error) {
  const createSignedUrls = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const client = {
    storage: { from: vi.fn(() => ({ createSignedUrls })) },
  } as unknown as SupabaseClient<Database>;
  return { client, createSignedUrls };
}

function photo(storagePath: string): CommentPhoto {
  return {
    id: storagePath,
    storagePath,
    position: 0,
    width: 100,
    height: 100,
    altText: null,
    moderationStatus: "approved",
    signedUrl: null,
  };
}

describe("signCommentPhotoUrls", () => {
  it("maps denied or missing items to null and signs the rest (AC-3)", async () => {
    const { client, createSignedUrls } = fakeClient({
      data: [
        { path: "a.jpg", signedUrl: "https://x/sign/a", error: null },
        {
          path: "b.jpg",
          signedUrl: "",
          error: "Either the object does not exist or you do not have access to it",
        },
      ],
      error: null,
    });

    const result = await signCommentPhotoUrls(client, ["a.jpg", "b.jpg", "a.jpg"]);

    expect(createSignedUrls).toHaveBeenCalledWith(
      ["a.jpg", "b.jpg"],
      COMMENT_PHOTO_SIGNED_URL_TTL_SECONDS,
    );
    expect(result.get("a.jpg")).toBe("https://x/sign/a");
    expect(result.get("b.jpg")).toBeNull();
  });

  it("maps every path to null when the whole call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = fakeClient({ data: null, error: new Error("boom") });

    const result = await signCommentPhotoUrls(client, ["a.jpg", "b.jpg"]);

    expect([...result.values()]).toEqual([null, null]);
  });

  it("never throws when the request rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = fakeClient(new Error("network"));

    await expect(signCommentPhotoUrls(client, ["a.jpg"])).resolves.toEqual(
      new Map([["a.jpg", null]]),
    );
  });

  it("makes no request for an empty list", async () => {
    const { client, createSignedUrls } = fakeClient({ data: [], error: null });

    expect((await signCommentPhotoUrls(client, [])).size).toBe(0);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});

describe("withSignedCommentPhotoUrls", () => {
  it("signs a whole page in one request (AC-5)", async () => {
    const { client, createSignedUrls } = fakeClient({
      data: [
        { path: "a.jpg", signedUrl: "https://x/sign/a", error: null },
        { path: "b.jpg", signedUrl: "https://x/sign/b", error: null },
        { path: "c.jpg", signedUrl: "", error: "denied" },
      ],
      error: null,
    });

    const comments = await withSignedCommentPhotoUrls(client, [
      { id: "1", photos: [photo("a.jpg"), photo("b.jpg")] },
      { id: "2", photos: [photo("c.jpg")] },
      { id: "3", photos: [] },
    ]);

    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(comments.map((c) => c.photos.map((p) => p.signedUrl))).toEqual([
      ["https://x/sign/a", "https://x/sign/b"],
      [null],
      [],
    ]);
  });

  it("skips the request when no comment has photos", async () => {
    const { client, createSignedUrls } = fakeClient({ data: [], error: null });

    await withSignedCommentPhotoUrls(client, [{ id: "1", photos: [] }]);

    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});

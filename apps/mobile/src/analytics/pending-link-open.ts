import { buildRecipeLinkOpenedEvent, type RecipeLinkOpenedProperties } from "@bartendingapp/shared";

// Spec 0105 AC-11: one `recipe_link_opened` per shared link that opens the
// app. `+native-intent` notes the link's recipe id. The root layout sends it
// once analytics is started (age confirmed, spec 0037 AC-15). Each new link is
// also flushed at once, so a link that arrives after age is confirmed sends
// right away. One slot at the I/O edge, beside the PostHog client's own
// module state.

export interface PendingLinkOpenDeps {
  readonly isStarted: () => boolean;
  readonly send: (name: string, properties: RecipeLinkOpenedProperties) => void;
  readonly platform: RecipeLinkOpenedProperties["platform"];
}

export interface PendingLinkOpen {
  /** Remember a link open; a newer one replaces one not sent yet. */
  readonly note: (recipeId: string) => void;
  /** Send the noted link open if analytics is started, then forget it. */
  readonly flush: () => void;
}

export function createPendingLinkOpen(deps: PendingLinkOpenDeps): PendingLinkOpen {
  let pendingId: string | null = null;

  const flush = () => {
    if (pendingId === null || !deps.isStarted()) {
      return;
    }
    const event = buildRecipeLinkOpenedEvent({ recipe_id: pendingId, platform: deps.platform });
    pendingId = null;
    deps.send(event.name, event.properties);
  };

  return {
    note: (recipeId) => {
      pendingId = recipeId;
    },
    flush,
  };
}

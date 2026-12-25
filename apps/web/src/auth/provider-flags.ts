import type { OAuthProvider } from "@bartendingapp/shared";

/** Spec 0044 AC-5: web shows Google then Apple. */
export const WEB_PROVIDER_ORDER: readonly OAuthProvider[] = ["google", "apple"];

export type ProviderFlags = Readonly<Record<OAuthProvider, boolean>>;

// Read literally so Next inlines them at build time. Only the string "true"
// turns a button on, so a provider ships dark until its console setup is done.
const WEB_PROVIDER_FLAGS: ProviderFlags = {
  google: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true",
  apple: process.env.NEXT_PUBLIC_AUTH_APPLE_ENABLED === "true",
};

export function enabledWebProviders(
  flags: ProviderFlags = WEB_PROVIDER_FLAGS,
): readonly OAuthProvider[] {
  return WEB_PROVIDER_ORDER.filter((provider) => flags[provider]);
}

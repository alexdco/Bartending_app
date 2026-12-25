"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AuthError, type OAuthProvider } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { enabledWebProviders } from "./provider-flags";
import { useStartProviderLink } from "./use-auth-mutations";

function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" width={18} height={18}>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={18} height={18} fill="currentColor">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

const LOGOS: Record<OAuthProvider, () => React.JSX.Element> = {
  google: GoogleLogo,
  apple: AppleLogo,
};

function useProviderErrorMessage() {
  const t = useTranslations("account");
  return (provider: OAuthProvider, error: unknown): string | null => {
    if (!(error instanceof AuthError)) return t("errorGeneric");
    switch (error.reason) {
      case "oauth_cancelled":
        return null;
      case "provider_unavailable":
        return provider === "google"
          ? t("providerUnavailableGoogle")
          : t("providerUnavailableApple");
      default:
        return t("errorGeneric");
    }
  };
}

/**
 * Spec 0044 AC-5: Continue with Google and Apple above the guest email form,
 * then an "or" divider. Renders nothing when every provider flag is off.
 */
export function ProviderButtons() {
  const t = useTranslations("account");
  const providers = enabledWebProviders();
  const startLink = useStartProviderLink();
  const errorMessage = useProviderErrorMessage();
  // linkIdentity resolves just before the page navigates away; stay disabled
  // until then so a second tap cannot start a second link attempt.
  const [redirecting, setRedirecting] = useState(false);
  const busy = startLink.isPending || redirecting;

  if (providers.length === 0) {
    return null;
  }

  const message =
    startLink.isError && startLink.variables
      ? errorMessage(startLink.variables, startLink.error)
      : null;

  return (
    <div className="flex flex-col gap-three">
      <div className="flex flex-col gap-two">
        {providers.map((provider) => {
          const Logo = LOGOS[provider];
          return (
            <button
              key={provider}
              type="button"
              className={`provider-button provider-button-${provider}`}
              disabled={busy}
              onClick={() => startLink.mutate(provider, { onSuccess: () => setRedirecting(true) })}
            >
              <Logo />
              <span>
                {provider === "google" ? t("continueWithGoogle") : t("continueWithApple")}
              </span>
            </button>
          );
        })}
      </div>
      {message && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {message}
        </Text>
      )}
      <div className="flex items-center gap-three" role="separator">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <Text variant="bodySmall" muted>
          {t("orDivider")}
        </Text>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
    </div>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useSession } from "@/auth/use-session";
import { useTasteProfileState } from "./use-taste-profile";

/**
 * Where the search page's For you link leads when it cannot be picked yet:
 * guests are asked to create an account first, signed in users to take the
 * taste profile. Someone who already has a profile is sent back to For you.
 */
export function ForYouLockedPageClient() {
  const t = useTranslations("forYouLocked");
  const { isLinked, isLoading } = useSession();
  const taste = useTasteProfileState();

  const body = isLoading ? (
    <Spinner />
  ) : !isLinked ? (
    <>
      <Text muted>{t("guestBody")}</Text>
      <Link href="/account" className="w-fit">
        <Button>{t("guestAction")}</Button>
      </Link>
    </>
  ) : taste.status === "exists" ? (
    <>
      <Text muted>{t("readyBody")}</Text>
      <Link href="/search?sort=for_you" className="w-fit">
        <Button>{t("readyAction")}</Button>
      </Link>
    </>
  ) : (
    <>
      <Text muted>{t("memberBody")}</Text>
      <Link href="/taste-profile" className="w-fit">
        <Button>{t("memberAction")}</Button>
      </Link>
    </>
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-four p-six">
      <BackButton />
      <Text variant="display" as="h1">
        {t("title")}
      </Text>
      {body}
    </div>
  );
}

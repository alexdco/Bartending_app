import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Text } from "./text";

export function SiteFooter() {
  const t = useTranslations("footer");

  return (
    <footer className="flex flex-wrap items-center justify-between gap-four surface-inverse border-t border-border-subtle bg-surface-nav px-six py-three">
      <div className="flex flex-wrap items-center gap-four">
        <Link href="/privacy">
          <Text variant="label" as="span" muted>
            {t("privacyPolicy")}
          </Text>
        </Link>
        {/* Spec 0095 AC-11: hidden before paint in mocktails mode. */}
        <Link href="/best-starter-bottles" data-mocktails="hide">
          <Text variant="label" as="span" muted>
            {t("bestStarterBottles")}
          </Text>
        </Link>
      </div>
      <Text variant="label" as="p" muted>
        {t("responsibleDrinking")}
      </Text>
    </footer>
  );
}

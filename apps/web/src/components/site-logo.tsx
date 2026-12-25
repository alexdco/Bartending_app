import { useTranslations } from "next-intl";
import { BRAND_NAME } from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { Text } from "./text";

export function SiteLogo() {
  const t = useTranslations("nav");

  return (
    <Link href="/" aria-label={t("logoHome")} className="flex items-center gap-two">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="text-accent-soft"
      >
        <path
          d="M4 5H20C20 9.4 16.6 12.2 12.7 12.5V18H16A1 1 0 0 1 16 20H8A1 1 0 0 1 8 18H11.3V12.5C7.4 12.2 4 9.4 4 5Z"
          fill="currentColor"
        />
        <path d="M6.5 6.4H17.5" stroke="var(--color-bg)" strokeWidth="1.25" strokeLinecap="round" />
      </svg>
      <Text variant="subheading" as="span" className="font-display tracking-tight">
        {BRAND_NAME}
      </Text>
    </Link>
  );
}

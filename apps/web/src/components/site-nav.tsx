"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog, DropdownMenu, VisuallyHidden } from "radix-ui";
import {
  avatarSize,
  getInitials,
  LAUNCHED_LOCALES,
  LOCALE_HREFLANG,
  LOCALE_NATIVE_NAME,
  type Locale,
} from "@bartendingapp/shared";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Text } from "./text";
import { SiteLogo } from "./site-logo";
import { useSession } from "@/auth/use-session";
import { useProfile, useUpdateLocale, useUpdateBartenderModeEnabled } from "@/auth/use-preferences";
import { useSignOut } from "@/auth/use-auth-mutations";
import { useMocktailsOnly } from "@/age-gate/age-gate-store";
import { DrinkFilterToggle } from "@/mocktails/drink-filter-toggle";
import { useTheme, type ThemePreference } from "@/theme/use-theme";

function PersonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-8 2.2-8 5v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1c0-2.8-3.6-5-8-5Z" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M6.4 4.99 4.99 6.4 10.59 12l-5.6 5.6 1.41 1.41L12 13.41l5.6 5.6 1.41-1.41-5.6-5.6 5.6-5.6-1.41-1.41L12 10.59l-5.6-5.6Z" />
    </svg>
  );
}

const themeOptions: { value: ThemePreference; key: "themeLight" | "themeDark" | "themeSystem" }[] =
  [
    { value: "light", key: "themeLight" },
    { value: "dark", key: "themeDark" },
    { value: "system", key: "themeSystem" },
  ];

function themeLabelKey(preference: ThemePreference) {
  return themeOptions.find((option) => option.value === preference)?.key ?? "themeSystem";
}

/**
 * Switching locale is a route change (the URL segment is the source of truth,
 * AC-5), not just local state. Also syncs to the account when signed in
 * (AC-4); a signed out visitor's choice is carried by next-intl's own
 * NEXT_LOCALE cookie via the route change alone.
 */
function useLocaleSwitch() {
  const router = useRouter();
  const pathname = usePathname();
  const { isLinked } = useSession();
  const updateLocale = useUpdateLocale();

  return (next: Locale) => {
    router.replace(pathname, { locale: next });
    if (isLinked) {
      updateLocale.mutate(next);
    }
  };
}

function LanguageSubmenu() {
  const t = useTranslations("language");
  const activeLocale = useLocale() as Locale;
  const switchLocale = useLocaleSwitch();

  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className="flex cursor-pointer items-center justify-between px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected data-[state=open]:bg-surface-selected">
        <Text variant="label" as="span">
          {t("label")}
        </Text>
        <Text
          variant="label"
          as="span"
          className="text-text-muted"
          lang={LOCALE_HREFLANG[activeLocale]}
        >
          {LOCALE_NATIVE_NAME[activeLocale]}
        </Text>
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent
          sideOffset={4}
          alignOffset={-4}
          className="min-w-32 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
        >
          <DropdownMenu.RadioGroup
            value={activeLocale}
            onValueChange={(value) => switchLocale(value as Locale)}
          >
            {LAUNCHED_LOCALES.map((value) => (
              <DropdownMenu.RadioItem
                key={value}
                value={value}
                className="block cursor-pointer px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected data-[state=checked]:bg-surface-selected"
              >
                <Text variant="label" as="span" lang={LOCALE_HREFLANG[value]}>
                  {LOCALE_NATIVE_NAME[value]}
                </Text>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

// Spec 0064 AC-21: signed in users only.
const submissionLinks = [
  { href: "/my-recipes/new", key: "submitRecipe" },
  { href: "/my-recipes", key: "myRecipes" },
] as const;

// Theme lives in localStorage, so guests and signed in users share it.
function ThemeSubmenu() {
  const { preference, setTheme } = useTheme();
  const t = useTranslations("nav");

  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className="flex cursor-pointer items-center justify-between px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected data-[state=open]:bg-surface-selected">
        <Text variant="label" as="span">
          {t("theme")}
        </Text>
        <Text variant="label" as="span" className="text-text-muted">
          {t(themeLabelKey(preference))}
        </Text>
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent
          sideOffset={4}
          alignOffset={-4}
          className="min-w-32 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
        >
          <DropdownMenu.RadioGroup
            value={preference}
            onValueChange={(value) => setTheme(value as ThemePreference)}
          >
            {themeOptions.map((option) => (
              <DropdownMenu.RadioItem
                key={option.value}
                value={option.value}
                className="block cursor-pointer px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected data-[state=checked]:bg-surface-selected"
              >
                <Text variant="label" as="span">
                  {t(option.key)}
                </Text>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

function DrawerThemeSection() {
  const { preference, setTheme } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const t = useTranslations("nav");

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between rounded-medium px-three py-two hover:bg-surface-selected"
      >
        <Text variant="label" as="span">
          {t("theme")}
        </Text>
        <Text variant="label" as="span" className="text-text-muted">
          {t(themeLabelKey(preference))}
        </Text>
      </button>
      {expanded ? (
        <div className="flex flex-col gap-one pl-three">
          {themeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTheme(option.value)}
              className={
                option.value === preference
                  ? "block rounded-medium bg-surface-selected px-three py-two text-left"
                  : "block rounded-medium px-three py-two text-left hover:bg-surface-selected"
              }
            >
              <Text variant="label" as="span">
                {t(option.key)}
              </Text>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function NavBadge() {
  const { session, isLinked, isLoading } = useSession();
  const { data: profile } = useProfile();
  const signOut = useSignOut();
  const updateBartenderModeEnabled = useUpdateBartenderModeEnabled();
  const t = useTranslations("nav");
  // Spec 0063 AC-11, AC-12: no sign in, account, or Bartender Mode entry in
  // mocktails only mode. This menu renders only after hydration (it waits for
  // the session), so leaving the items out is enough.
  const mocktailsOnly = useMocktailsOnly();

  if (isLoading) {
    return null;
  }

  if (!isLinked) {
    return (
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" aria-label={t("accountMenu")} className="rounded-full">
            <span
              className="flex items-center justify-center rounded-full bg-surface-selected text-text-muted"
              style={{ width: avatarSize.web, height: avatarSize.web }}
            >
              <PersonIcon />
            </span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            className="min-w-40 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
          >
            {!mocktailsOnly && (
              <>
                <DropdownMenu.Item asChild>
                  <Link
                    href="/account"
                    className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
                  >
                    <Text variant="label" as="span">
                      {t("signIn")}
                    </Text>
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-two h-px bg-border" />
              </>
            )}
            <DropdownMenu.Item asChild>
              <Link
                href="/saved"
                className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
              >
                <Text variant="label" as="span">
                  {t("saved")}
                </Text>
              </Link>
            </DropdownMenu.Item>
            {/* Spec 0081 AC-6, AC-8: guests can take the quiz too. */}
            <DropdownMenu.Item asChild>
              <Link
                href="/taste-profile"
                className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
              >
                <Text variant="label" as="span">
                  {t("tasteProfile")}
                </Text>
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-two h-px bg-border" />
            <ThemeSubmenu />
            <LanguageSubmenu />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    );
  }

  const initials = getInitials(profile?.displayName ?? null, session?.user.email ?? null);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={t("accountMenu")} className="rounded-full">
          <span
            className="flex items-center justify-center rounded-full bg-accent text-accent-text"
            style={{ width: avatarSize.web, height: avatarSize.web }}
          >
            <Text variant="label" as="span" className="text-accent-text">
              {initials}
            </Text>
          </span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="min-w-40 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
        >
          {!mocktailsOnly && (
            <DropdownMenu.Item asChild>
              <Link
                href="/account"
                className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
              >
                <Text variant="label" as="span">
                  {t("account")}
                </Text>
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item asChild>
            <Link
              href="/saved"
              className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
            >
              <Text variant="label" as="span">
                {t("saved")}
              </Text>
            </Link>
          </DropdownMenu.Item>
          {/* Spec 0081 AC-8. */}
          <DropdownMenu.Item asChild>
            <Link
              href="/taste-profile"
              className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
            >
              <Text variant="label" as="span">
                {t("tasteProfile")}
              </Text>
            </Link>
          </DropdownMenu.Item>
          {/* Spec 0064 AC-21; hidden in mocktails only mode (AC-20). */}
          {!mocktailsOnly &&
            submissionLinks.map((link) => (
              <DropdownMenu.Item key={link.href} asChild>
                <Link
                  href={link.href}
                  className="block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
                >
                  <Text variant="label" as="span">
                    {t(link.key)}
                  </Text>
                </Link>
              </DropdownMenu.Item>
            ))}
          <DropdownMenu.Separator className="my-two h-px bg-border" />
          <ThemeSubmenu />
          <LanguageSubmenu />
          {!mocktailsOnly && (
            <DropdownMenu.Item
              className="flex cursor-pointer items-center justify-between px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
              onSelect={(event) => {
                event.preventDefault();
                updateBartenderModeEnabled.mutate(!(profile?.bartenderModeEnabled ?? true));
              }}
            >
              <Text variant="label" as="span">
                {t("bartenderMode")}
              </Text>
              <Text variant="label" as="span" className="text-text-muted">
                {(profile?.bartenderModeEnabled ?? true) ? t("on") : t("off")}
              </Text>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-two h-px bg-border" />
          <DropdownMenu.Item
            className="block cursor-pointer px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
            onSelect={() => signOut.mutate()}
          >
            <Text variant="label" as="span">
              {t("signOut")}
            </Text>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const navLinks = [
  { href: "/", key: "home" },
  { href: "/search", key: "search" },
  { href: "/pantry", key: "pantry" },
  { href: "/drink-ideas", key: "drinkIdeas" },
  { href: "/popular", key: "popular" },
  { href: "/learn", key: "learn" },
  { href: "/service", key: "service", requiresBartenderMode: true },
] as const;

const pantrySubLinks = [
  { href: "/pantry", key: "pantry" },
  { href: "/shopping-list", key: "shoppingList" },
  { href: "/party", key: "partyPlans" },
  // Spec 0113 AC-1.
  { href: "/batch", key: "batchCalculator" },
] as const;

const learnSubLinks = [
  { href: "/learn", key: "learn" },
  { href: "/quizzes", key: "quizzes" },
] as const;

// Spec 0063 AC-11: Service is a bar feature, hidden in mocktails only mode.
function visibleNavLinks(bartenderModeEnabled: boolean, mocktailsOnly: boolean) {
  return navLinks.filter(
    (link) => !("requiresBartenderMode" in link) || (bartenderModeEnabled && !mocktailsOnly),
  );
}

// Spec 0063 AC-10: quizzes are hidden in mocktails only mode. Both Learn
// menus render their sub links only after hydration, so filtering is enough.
function visibleLearnSubLinks(mocktailsOnly: boolean) {
  return learnSubLinks.filter((link) => !mocktailsOnly || link.key !== "quizzes");
}

function NavPantryDropdown({ isActive }: { isActive: boolean }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const closeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimeout = () => {
    if (closeTimeout.current !== null) {
      clearTimeout(closeTimeout.current);
      closeTimeout.current = null;
    }
  };

  const openNow = () => {
    clearCloseTimeout();
    setOpen(true);
  };

  const closeSoon = () => {
    clearCloseTimeout();
    closeTimeout.current = setTimeout(() => setOpen(false), 150);
  };

  useEffect(() => clearCloseTimeout, []);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <div onMouseEnter={openNow} onMouseLeave={closeSoon}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={
              isActive
                ? "flex items-center gap-one rounded-medium bg-accent px-three py-one text-accent-text outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
                : "flex items-center gap-one rounded-medium px-three py-one transition-colors hover:bg-surface-selected outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
            }
          >
            <Text variant="label" as="span" className={isActive ? "text-accent-text" : undefined}>
              {t("pantry")}
            </Text>
            <ChevronDownIcon />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            onMouseEnter={openNow}
            onMouseLeave={closeSoon}
            className="min-w-40 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
          >
            {pantrySubLinks.map((link) => {
              const linkIsActive = pathname.startsWith(link.href);

              return (
                <DropdownMenu.Item key={link.href} asChild>
                  <Link
                    href={link.href}
                    className={
                      linkIsActive
                        ? "block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus bg-surface-selected"
                        : "block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
                    }
                  >
                    <Text variant="label" as="span">
                      {t(link.key)}
                    </Text>
                  </Link>
                </DropdownMenu.Item>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </div>
    </DropdownMenu.Root>
  );
}

function NavLearnDropdown({ isActive }: { isActive: boolean }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const subLinks = visibleLearnSubLinks(useMocktailsOnly());
  const [open, setOpen] = useState(false);
  const closeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimeout = () => {
    if (closeTimeout.current !== null) {
      clearTimeout(closeTimeout.current);
      closeTimeout.current = null;
    }
  };

  const openNow = () => {
    clearCloseTimeout();
    setOpen(true);
  };

  const closeSoon = () => {
    clearCloseTimeout();
    closeTimeout.current = setTimeout(() => setOpen(false), 150);
  };

  useEffect(() => clearCloseTimeout, []);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <div onMouseEnter={openNow} onMouseLeave={closeSoon}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={
              isActive
                ? "flex items-center gap-one rounded-medium bg-accent px-three py-one text-accent-text outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
                : "flex items-center gap-one rounded-medium px-three py-one transition-colors hover:bg-surface-selected outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
            }
          >
            <Text variant="label" as="span" className={isActive ? "text-accent-text" : undefined}>
              {t("learn")}
            </Text>
            <ChevronDownIcon />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            onMouseEnter={openNow}
            onMouseLeave={closeSoon}
            className="min-w-40 rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
          >
            {subLinks.map((link) => {
              const linkIsActive = pathname.startsWith(link.href);

              return (
                <DropdownMenu.Item key={link.href} asChild>
                  <Link
                    href={link.href}
                    className={
                      linkIsActive
                        ? "block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus bg-surface-selected"
                        : "block px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus hover:bg-surface-selected"
                    }
                  >
                    <Text variant="label" as="span">
                      {t(link.key)}
                    </Text>
                  </Link>
                </DropdownMenu.Item>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </div>
    </DropdownMenu.Root>
  );
}

function DrawerLanguageSection() {
  const t = useTranslations("language");
  const activeLocale = useLocale() as Locale;
  const switchLocale = useLocaleSwitch();
  const [expanded, setExpanded] = useState(false);

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between rounded-medium px-three py-two hover:bg-surface-selected"
      >
        <Text variant="label" as="span">
          {t("label")}
        </Text>
        <Text
          variant="label"
          as="span"
          className="text-text-muted"
          lang={LOCALE_HREFLANG[activeLocale]}
        >
          {LOCALE_NATIVE_NAME[activeLocale]}
        </Text>
      </button>
      {expanded ? (
        <div className="flex flex-col gap-one pl-three">
          {LAUNCHED_LOCALES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => switchLocale(value)}
              className={
                value === activeLocale
                  ? "block rounded-medium bg-surface-selected px-three py-two text-left"
                  : "block rounded-medium px-three py-two text-left hover:bg-surface-selected"
              }
            >
              <Text variant="label" as="span" lang={LOCALE_HREFLANG[value]}>
                {LOCALE_NATIVE_NAME[value]}
              </Text>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DrawerPantrySection({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const isActive = pantrySubLinks.some((link) => pathname.startsWith(link.href));
  const [expanded, setExpanded] = useState(isActive);

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className={
          isActive
            ? "flex w-full items-center justify-between rounded-medium bg-accent px-three py-two text-accent-text"
            : "flex w-full items-center justify-between rounded-medium px-three py-two hover:bg-surface-selected"
        }
      >
        <Text variant="label" as="span" className={isActive ? "text-accent-text" : undefined}>
          {t("pantry")}
        </Text>
        <ChevronDownIcon />
      </button>
      {expanded ? (
        <div className="flex flex-col gap-one pl-three">
          {pantrySubLinks.map((link) => {
            const linkIsActive = pathname.startsWith(link.href);

            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={onNavigate}
                className={
                  linkIsActive
                    ? "block rounded-medium bg-surface-selected px-three py-two text-left"
                    : "block rounded-medium px-three py-two text-left hover:bg-surface-selected"
                }
              >
                <Text variant="label" as="span">
                  {t(link.key)}
                </Text>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function DrawerLearnSection({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const isActive = pathname.startsWith("/learn") || pathname.startsWith("/quizzes");
  const [expanded, setExpanded] = useState(isActive);
  const subLinks = visibleLearnSubLinks(useMocktailsOnly());

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className={
          isActive
            ? "flex w-full items-center justify-between rounded-medium bg-accent px-three py-two text-accent-text"
            : "flex w-full items-center justify-between rounded-medium px-three py-two hover:bg-surface-selected"
        }
      >
        <Text variant="label" as="span" className={isActive ? "text-accent-text" : undefined}>
          {t("learn")}
        </Text>
        <ChevronDownIcon />
      </button>
      {expanded ? (
        <div className="flex flex-col gap-one pl-three">
          {subLinks.map((link) => {
            const linkIsActive = pathname.startsWith(link.href);

            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={onNavigate}
                className={
                  linkIsActive
                    ? "block rounded-medium bg-surface-selected px-three py-two text-left"
                    : "block rounded-medium px-three py-two text-left hover:bg-surface-selected"
                }
              >
                <Text variant="label" as="span">
                  {t(link.key)}
                </Text>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function DrawerAccountSection({ onNavigate }: { onNavigate: () => void }) {
  const { session, isLinked, isLoading } = useSession();
  const { data: profile } = useProfile();
  const signOut = useSignOut();
  const updateBartenderModeEnabled = useUpdateBartenderModeEnabled();
  const t = useTranslations("nav");
  // Spec 0063 AC-11, AC-12: the drawer opens only after hydration.
  const mocktailsOnly = useMocktailsOnly();

  if (isLoading) {
    return null;
  }

  if (!isLinked) {
    return (
      <div className="flex flex-col gap-two">
        {!mocktailsOnly && (
          <Link
            href="/account"
            onClick={onNavigate}
            className="block rounded-medium px-three py-two hover:bg-surface-selected"
          >
            <Text variant="label" as="span">
              {t("signIn")}
            </Text>
          </Link>
        )}
        <Link
          href="/saved"
          onClick={onNavigate}
          className="block rounded-medium px-three py-two hover:bg-surface-selected"
        >
          <Text variant="label" as="span">
            {t("saved")}
          </Text>
        </Link>
        {/* Spec 0081 AC-8. */}
        <Link
          href="/taste-profile"
          onClick={onNavigate}
          className="block rounded-medium px-three py-two hover:bg-surface-selected"
        >
          <Text variant="label" as="span">
            {t("tasteProfile")}
          </Text>
        </Link>
        <DrawerThemeSection />
      </div>
    );
  }

  const initials = getInitials(profile?.displayName ?? null, session?.user.email ?? null);

  return (
    <div className="flex flex-col gap-two">
      <div className="flex items-center gap-three px-three py-two">
        <span
          className="flex items-center justify-center rounded-full bg-accent text-accent-text"
          style={{ width: avatarSize.web, height: avatarSize.web }}
        >
          <Text variant="label" as="span" className="text-accent-text">
            {initials}
          </Text>
        </span>
      </div>
      {!mocktailsOnly && (
        <Link
          href="/account"
          onClick={onNavigate}
          className="block rounded-medium px-three py-two hover:bg-surface-selected"
        >
          <Text variant="label" as="span">
            {t("account")}
          </Text>
        </Link>
      )}
      <Link
        href="/saved"
        onClick={onNavigate}
        className="block rounded-medium px-three py-two hover:bg-surface-selected"
      >
        <Text variant="label" as="span">
          {t("saved")}
        </Text>
      </Link>
      {/* Spec 0081 AC-8. */}
      <Link
        href="/taste-profile"
        onClick={onNavigate}
        className="block rounded-medium px-three py-two hover:bg-surface-selected"
      >
        <Text variant="label" as="span">
          {t("tasteProfile")}
        </Text>
      </Link>
      {!mocktailsOnly &&
        submissionLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={onNavigate}
            className="block rounded-medium px-three py-two hover:bg-surface-selected"
          >
            <Text variant="label" as="span">
              {t(link.key)}
            </Text>
          </Link>
        ))}
      <DrawerThemeSection />
      {!mocktailsOnly && (
        <button
          type="button"
          onClick={() =>
            updateBartenderModeEnabled.mutate(!(profile?.bartenderModeEnabled ?? true))
          }
          className="flex w-full items-center justify-between rounded-medium px-three py-two hover:bg-surface-selected"
        >
          <Text variant="label" as="span">
            {t("bartenderMode")}
          </Text>
          <Text variant="label" as="span" className="text-text-muted">
            {(profile?.bartenderModeEnabled ?? true) ? t("on") : t("off")}
          </Text>
        </button>
      )}
      <button
        type="button"
        onClick={() => signOut.mutate()}
        className="block rounded-medium px-three py-two text-left hover:bg-surface-selected"
      >
        <Text variant="label" as="span">
          {t("signOut")}
        </Text>
      </button>
    </div>
  );
}

function MobileNavDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const { data: profile } = useProfile();
  const links = visibleNavLinks(profile?.bartenderModeEnabled ?? true, useMocktailsOnly());

  useEffect(() => {
    onOpenChange(false);
  }, [pathname, onOpenChange]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        onOpenChange(false);
      }
    };
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, [onOpenChange]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={open ? t("closeNavigation") : t("openNavigation")}
          className="flex md:hidden items-center justify-center rounded-medium p-two"
        >
          {open ? <CloseIcon /> : <HamburgerIcon />}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="drawer-content fixed inset-y-0 right-0 z-50 flex w-[min(320px,85vw)] flex-col overflow-y-auto rounded-l-large border-l border-border-subtle bg-surface-elevated p-four">
          <VisuallyHidden.Root asChild>
            <Dialog.Title>{t("navigation")}</Dialog.Title>
          </VisuallyHidden.Root>
          <div className="flex flex-col gap-one">
            {links.map(({ href, key }) => {
              if (key === "pantry") {
                return <DrawerPantrySection key={href} onNavigate={() => onOpenChange(false)} />;
              }

              if (key === "learn") {
                return <DrawerLearnSection key={href} onNavigate={() => onOpenChange(false)} />;
              }

              const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => onOpenChange(false)}
                  className={
                    isActive
                      ? "block rounded-medium bg-accent px-three py-two text-accent-text"
                      : "block rounded-medium px-three py-two hover:bg-surface-selected"
                  }
                >
                  <Text
                    variant="label"
                    as="span"
                    className={isActive ? "text-accent-text" : undefined}
                  >
                    {t(key)}
                  </Text>
                </Link>
              );
            })}
          </div>
          <div className="my-three h-px bg-border" />
          <div className="flex px-three">
            <DrinkFilterToggle />
          </div>
          <DrawerLanguageSection />
          <div className="my-three h-px bg-border" />
          <DrawerAccountSection onNavigate={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Spec 0063 AC-15: plain text, not a control. Server rendered and marked as a
// notice, so globals.css shows it only in mocktails only mode, before paint.
function MocktailsBadge() {
  const t = useTranslations("mocktails");
  return (
    <span
      data-mocktails="notice"
      className="inline-flex items-center rounded-full border border-border bg-surface-selected px-three py-one text-label text-text"
    >
      {t("badge")}
    </span>
  );
}

export function SiteNav() {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { data: profile } = useProfile();
  const links = visibleNavLinks(profile?.bartenderModeEnabled ?? true, useMocktailsOnly());

  return (
    <nav className="flex items-center justify-between surface-inverse border-b border-border-subtle bg-surface-nav px-six py-three">
      <div className="flex items-center gap-five">
        <SiteLogo />
        <MocktailsBadge />
        <div className="hidden md:flex">
          <DrinkFilterToggle />
        </div>
        <div className="hidden md:flex items-center gap-four">
          {links.map(({ href, key }) => {
            const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

            if (key === "pantry") {
              return (
                <NavPantryDropdown
                  key={href}
                  isActive={pantrySubLinks.some((link) => pathname.startsWith(link.href))}
                />
              );
            }

            if (key === "learn") {
              return (
                <NavLearnDropdown
                  key={href}
                  isActive={isActive || pathname.startsWith("/quizzes")}
                />
              );
            }

            return (
              <Link
                key={href}
                href={href}
                // Spec 0063 AC-11, AC-14: this link is server rendered before
                // the mode is known, so CSS hides it before paint as well.
                data-mocktails={key === "service" ? "hide" : undefined}
                className={
                  isActive
                    ? "rounded-medium bg-accent px-three py-one text-accent-text"
                    : "rounded-medium px-three py-one transition-colors hover:bg-surface-selected"
                }
              >
                <Text
                  variant="label"
                  as="span"
                  className={isActive ? "text-accent-text" : undefined}
                >
                  {t(key)}
                </Text>
              </Link>
            );
          })}
        </div>
      </div>
      <div className="hidden items-center gap-two md:flex">
        <NavBadge />
      </div>
      <MobileNavDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
    </nav>
  );
}

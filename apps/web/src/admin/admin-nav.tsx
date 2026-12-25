"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Text } from "@/components/text";
import { AdminReviewBadge } from "./admin-review-badge";
import { useConfirmLeave } from "./leave-guard";

const adminLinks = [
  { href: "/admin/comments", key: "comments" },
  { href: "/admin/recipes", key: "recipes" },
  { href: "/admin/ingredients", key: "ingredients" },
  { href: "/admin/swaps", key: "swaps" },
  { href: "/admin/submissions", key: "submissions" },
  { href: "/admin/articles", key: "articles" },
  { href: "/admin/glossary", key: "glossary" },
] as const;

export function AdminNav() {
  const t = useTranslations("admin");
  // Asks first when the article editor has unsaved changes (spec 0069 AC-13).
  const confirmLeave = useConfirmLeave();

  return (
    <nav className="flex flex-wrap gap-four border-b border-border pb-three">
      {adminLinks.map((link) => (
        <span key={link.href} className="flex items-center gap-one">
          <Link
            href={link.href}
            onClick={(event) => {
              if (!confirmLeave()) event.preventDefault();
            }}
            className="underline-offset-4 hover:underline"
          >
            <Text variant="label" as="span">
              {t(link.key)}
            </Text>
          </Link>
          {link.key === "comments" && <AdminReviewBadge />}
        </span>
      ))}
    </nav>
  );
}

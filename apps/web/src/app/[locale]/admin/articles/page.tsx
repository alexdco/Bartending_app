import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminLearnArticleList } from "@/admin/admin-learn-article-list";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("articlesMetaTitle") };
}

// Spec 0069 AC-1, AC-11: every Learn article, any status, admin only.
export default async function AdminArticlesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdminPage(locale);
  const t = await getTranslations("admin");

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <Text variant="display" as="h1">
        {t("articles")}
      </Text>
      <AdminNav />
      <AdminLearnArticleList />
    </main>
  );
}

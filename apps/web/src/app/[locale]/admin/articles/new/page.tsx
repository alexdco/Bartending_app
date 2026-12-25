import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminLearnArticleForm } from "@/admin/admin-learn-article-form";
import { LeaveGuardProvider } from "@/admin/leave-guard";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("newArticleMetaTitle") };
}

// Spec 0069 AC-2, AC-11: a new article, by hand or from an AI draft.
export default async function NewAdminArticlePage({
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
        {t("newArticle")}
      </Text>
      <LeaveGuardProvider>
        <AdminNav />
        <AdminLearnArticleForm article={null} />
      </LeaveGuardProvider>
    </main>
  );
}

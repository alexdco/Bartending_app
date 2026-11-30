import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { fetchAdminLearnArticle, isUuid } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminLearnArticleForm } from "@/admin/admin-learn-article-form";
import { LeaveGuardProvider } from "@/admin/leave-guard";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("editArticleMetaTitle") };
}

// Spec 0069 AC-3, AC-11: the admin gate runs before any article data is read.
export default async function EditAdminArticlePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const supabase = await requireAdminPage(locale);

  // Postgres throws on a malformed uuid instead of returning no row.
  if (!isUuid(id)) {
    notFound();
  }

  const { data: article, error } = await fetchAdminLearnArticle(supabase, id);
  if (error) {
    throw new Error(`fetchAdminLearnArticle failed: ${error.reason}`);
  }
  if (!article) {
    notFound();
  }

  const t = await getTranslations("admin");

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <Text variant="display" as="h1">
        {t("editArticle")}
      </Text>
      <LeaveGuardProvider>
        <AdminNav />
        <AdminLearnArticleForm key={article.id} article={article} />
      </LeaveGuardProvider>
    </main>
  );
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminGlossaryList } from "@/admin/admin-glossary-list";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("glossaryMetaTitle") };
}

// Spec 0088 AC-1, AC-2: the admin gate runs before any glossary data is read.
export default async function AdminGlossaryPage({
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
        {t("glossaryTitle")}
      </Text>
      <AdminNav />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-four">
        <AdminGlossaryList />
      </div>
    </main>
  );
}

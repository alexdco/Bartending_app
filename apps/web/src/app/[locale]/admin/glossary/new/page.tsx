import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminGlossaryEditor } from "@/admin/admin-glossary-editor";
import { LeaveGuardProvider } from "@/admin/leave-guard";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("glossaryNewMetaTitle") };
}

// Spec 0088 AC-1, AC-5: a new glossary term.
export default async function NewAdminGlossaryTermPage({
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
        {t("glossaryNewTitle")}
      </Text>
      <LeaveGuardProvider>
        <AdminNav />
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-four">
          <AdminGlossaryEditor term={null} />
        </div>
      </LeaveGuardProvider>
    </main>
  );
}

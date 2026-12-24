import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { fetchAdminGlossaryTerm } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminGlossaryEditPage } from "@/admin/admin-glossary-editor";
import { LeaveGuardProvider } from "@/admin/leave-guard";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("glossaryEditMetaTitle") };
}

// Spec 0088 AC-1, AC-4: the admin gate runs before the term is read. A
// malformed id or no term shows the not found page.
export default async function AdminGlossaryTermPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const supabase = await requireAdminPage(locale);

  const result = await fetchAdminGlossaryTerm(supabase, id);
  if (!result.ok && result.reason === "not_found") {
    notFound();
  }
  if (!result.ok) {
    throw new Error(`fetchAdminGlossaryTerm failed: ${result.message}`);
  }

  const t = await getTranslations("admin");

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <Text variant="display" as="h1">
        {t("glossaryEditTitle")}
      </Text>
      <LeaveGuardProvider>
        <AdminNav />
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-four">
          <AdminGlossaryEditPage id={id} initialData={result} />
        </div>
      </LeaveGuardProvider>
    </main>
  );
}

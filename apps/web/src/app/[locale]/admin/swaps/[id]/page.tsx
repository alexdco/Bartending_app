import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Text } from "@/components/text";
import { AdminNav } from "@/admin/admin-nav";
import { AdminSubstituteEditor } from "@/admin/admin-substitute-editor";
import { LeaveGuardProvider } from "@/admin/leave-guard";
import { requireAdminPage } from "@/admin/require-admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("swapEditorMetaTitle") };
}

// Spec 0087 AC-1, AC-3: the admin gate runs before any swap data is read.
// The editor loads the ingredient itself, so an unknown or malformed id shows
// its own "not found" message with a link back to the list.
export default async function AdminSwapEditorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireAdminPage(locale);
  const t = await getTranslations("admin");

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <Text variant="display" as="h1">
        {t("swapEditorTitle")}
      </Text>
      <LeaveGuardProvider>
        <AdminNav />
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-four">
          <AdminSubstituteEditor ingredientId={id} />
        </div>
      </LeaveGuardProvider>
    </main>
  );
}

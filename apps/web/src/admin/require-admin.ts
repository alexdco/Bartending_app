import { isAdmin } from "@bartendingapp/shared";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { redirect } from "@/i18n/navigation";

/**
 * Server gate for an admin page: a guest, an anonymous session, or a non
 * admin is redirected to the locale home before any admin markup or data is
 * rendered (the /admin/recipes pattern; spec 0069 AC-11). Returns the cookie
 * server client for the page's own reads.
 */
export async function requireAdminPage(locale: string) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.is_anonymous || !(await isAdmin(supabase, user.id))) {
    return redirect({ href: "/", locale });
  }

  return supabase;
}

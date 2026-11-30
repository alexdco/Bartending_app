import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

// Each app's tsconfig maps `@/*` to its own `src/*` (and mobile's `@/assets/*`
// to `assets/*`), so one global alias would be wrong for one of them. This
// resolves `@/` against the app the importing file lives in.
function appAlias(): Plugin {
  return {
    name: "app-alias",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!source.startsWith("@/") || !importer) return null;
      const app = /[\\/]apps[\\/](web|mobile)[\\/]/.exec(importer)?.[1];
      if (!app) return null;
      const rest = source.slice(2);
      const target =
        app === "mobile" && rest.startsWith("assets/")
          ? `${root}apps/mobile/${rest}`
          : `${root}apps/${app}/src/${rest}`;
      return this.resolve(target, importer, { skipSelf: true });
    },
  };
}

export default defineConfig({
  plugins: [appAlias()],
  test: {
    include: [
      "packages/**/*.test.ts",
      "apps/**/*.test.ts",
      "supabase/functions/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**"],
  },
});

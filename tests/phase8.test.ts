import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {
  getNextThemeMode,
  normalizeThemeMode,
  resolveThemeIsDark,
  THEME_STORAGE_KEY,
} from "../src/components/theme-toggle";

test("Phase 8: theme helpers resolve light/dark/system and cycle cleanly", () => {
  assert.equal(THEME_STORAGE_KEY, "api-tester-theme");
  assert.equal(normalizeThemeMode("dark"), "dark");
  assert.equal(normalizeThemeMode("light"), "light");
  assert.equal(normalizeThemeMode("system"), "system");
  assert.equal(normalizeThemeMode("invalid"), "system");
  assert.equal(normalizeThemeMode(null), "system");

  assert.equal(resolveThemeIsDark("dark", false), true);
  assert.equal(resolveThemeIsDark("light", true), false);
  assert.equal(resolveThemeIsDark("system", true), true);
  assert.equal(resolveThemeIsDark("system", false), false);

  assert.equal(getNextThemeMode("system"), "light");
  assert.equal(getNextThemeMode("light"), "dark");
  assert.equal(getNextThemeMode("dark"), "system");
});

test("Phase 8: public/theme-init.js applies .dark class and colorScheme from localStorage before paint", () => {
  const scriptPath = path.resolve(process.cwd(), "public/theme-init.js");
  const scriptSource = fs.readFileSync(scriptPath, "utf8");

  const runInit = (savedTheme: string | null, prefersDark: boolean) => {
    const classes = new Set<string>();
    const root = {
      classList: {
        toggle: (name: string, force?: boolean) => {
          if (force) classes.add(name);
          else classes.delete(name);
        },
      },
      style: { colorScheme: "" },
    };
    const sandboxWindow = {
      localStorage: {
        getItem: (key: string) => (key === THEME_STORAGE_KEY ? savedTheme : null),
      },
      matchMedia: () => ({ matches: prefersDark }),
    };
    vm.runInNewContext(scriptSource, {
      window: sandboxWindow,
      document: { documentElement: root },
    });
    return { isDark: classes.has("dark"), colorScheme: root.style.colorScheme };
  };

  assert.deepEqual(runInit("dark", false), { isDark: true, colorScheme: "dark" });
  assert.deepEqual(runInit("light", true), { isDark: false, colorScheme: "light" });
  assert.deepEqual(runInit("system", true), { isDark: true, colorScheme: "dark" });
  assert.deepEqual(runInit(null, false), { isDark: false, colorScheme: "light" });
});

test("Phase 8: layout.tsx loads /theme-init.js via external script src with suppressHydrationWarning", () => {
  const layoutSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/layout.tsx"),
    "utf8",
  );
  assert.ok(layoutSrc.includes("suppressHydrationWarning"));
  assert.ok(layoutSrc.includes('src="/theme-init.js"'));
  assert.ok(layoutSrc.includes("ThemeToggle"));
  assert.equal(layoutSrc.includes("dangerouslySetInnerHTML"), false);
});

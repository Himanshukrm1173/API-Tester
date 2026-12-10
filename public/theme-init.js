(function () {
  try {
    var key = "api-tester-theme";
    var saved = window.localStorage.getItem(key);
    var mode =
      saved === "light" || saved === "dark" || saved === "system"
        ? saved
        : "system";
    var prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = mode === "dark" || (mode === "system" && prefersDark);
    var root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isDark ? "dark" : "light";
  } catch {
    // Ignore storage/matchMedia errors in restricted environments
  }
})();

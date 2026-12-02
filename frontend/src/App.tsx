import { useCallback, useEffect, useState } from "react";
import { fetchTools } from "./api/client";
import { Dashboard } from "./components/Dashboard";
import { Header } from "./components/Header";
import { ToolWorkspace } from "./components/ToolWorkspace";
import { FALLBACK_TOOLS } from "./data/fallbackTools";
import type { BinariesMap, CanonicalToolId, ToolInfo } from "./types/api";

const THEME_STORAGE_KEY = "openpdf-web-theme";

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark") return true;
      if (saved === "light") return false;
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    } catch {
      return false;
    }
  });

  const [tools, setTools] = useState<ToolInfo[]>(FALLBACK_TOOLS);
  const [binaries, setBinaries] = useState<BinariesMap>({});
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [selectedToolId, setSelectedToolId] = useState<CanonicalToolId | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const data = await fetchTools();
      if (Array.isArray(data.tools) && data.tools.length > 0) {
        setTools(data.tools);
      }
      setBinaries(data.binaries || {});
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const selectedTool = selectedToolId
    ? tools.find((t) => t.id === selectedToolId) || null
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        selectedTool={selectedTool}
        onBackToDashboard={() => setSelectedToolId(null)}
        binaries={binaries}
        backendOnline={backendOnline}
        loadingCatalog={loadingCatalog}
        onRefreshCatalog={() => void loadCatalog()}
      />

      <main className="flex-1">
        {selectedTool ? (
          <ToolWorkspace tool={selectedTool} />
        ) : (
          <Dashboard
            tools={tools}
            backendOnline={backendOnline}
            onSelectTool={(t) => setSelectedToolId(t.id)}
          />
        )}
      </main>

      <footer className="border-t border-slate-200/80 py-5 text-center text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
        OpenPDF Web &mdash; Clean-room open PDF toolkit (PyMuPDF, Pillow, Tesseract, LibreOffice, Chromium)
      </footer>
    </div>
  );
}

export default App;

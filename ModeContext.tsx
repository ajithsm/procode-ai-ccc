import React, { createContext, useContext, useEffect, useState } from "react";

export type AppMode = "CC" | "AI";

interface ModeContextType {
  mode: AppMode;
  setMode: (m: AppMode) => void;
  toggleMode: () => void;
}

const ModeContext = createContext<ModeContextType>({
  mode: "CC",
  setMode: () => {},
  toggleMode: () => {},
});

export const ModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<AppMode>(() => {
    try {
      const v = localStorage.getItem("procode_mode");
      return (v as AppMode) || "CC";
    } catch {
      return "CC";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("procode_mode", mode);
    } catch {}
  }, [mode]);

  const toggleMode = () => setMode((m) => (m === "CC" ? "AI" : "CC"));

  return (
    <ModeContext.Provider value={{ mode, setMode, toggleMode }}>
      {children}
    </ModeContext.Provider>
  );
};

export const useMode = () => useContext(ModeContext);

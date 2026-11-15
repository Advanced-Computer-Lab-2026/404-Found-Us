/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useMantineColorScheme } from "@mantine/core";

export const PALETTES = [
    ["sky", "Sky"],
    ["indigo", "Indigo"],
    ["violet", "Violet"],
    ["emerald", "Emerald"],
    ["teal", "Teal"],
    ["rose", "Rose"],
    ["sunset", "Sunset"],
    ["graphite", "Graphite"],
] as const;
export type PaletteId = (typeof PALETTES)[number][0];
export type ThemeMode = "light" | "dark" | "auto";
type ThemePreferences = {
    palette: PaletteId;
    mode: ThemeMode;
    setPalette: (palette: PaletteId) => void;
    setMode: (mode: ThemeMode) => void;
    reset: () => void;
};
const ThemePreferencesContext = createContext<ThemePreferences | undefined>(undefined);
const PALETTE_KEY = "ui.palette";
const MODE_KEY = "ui.mode";

function stored<T extends string>(key: string, fallback: T): T {
    try {
        return (localStorage.getItem(key) as T | null) ?? fallback;
    } catch {
        return fallback;
    }
}
export function ThemePreferencesProvider({ children }: { children: ReactNode }) {
    const [palette, setPaletteState] = useState<PaletteId>(() => stored(PALETTE_KEY, "sky"));
    // Always light: a previously stored "auto" or "dark" is ignored.
    const [mode, setModeState] = useState<ThemeMode>("light");
    const { setColorScheme } = useMantineColorScheme();
    useEffect(() => {
        document.documentElement.dataset.palette = palette;
        try {
            localStorage.setItem(PALETTE_KEY, palette);
        } catch {
            /* storage is optional */
        }
    }, [palette]);
    useEffect(() => {
        // Synchronizes the persisted preference with Mantine's color-scheme attribute.
        setColorScheme(mode);
        try {
            localStorage.setItem(MODE_KEY, mode);
        } catch {
            /* storage is optional */
        }
    }, [mode, setColorScheme]);
    const setPalette = (next: PaletteId) => setPaletteState(next);
    const setMode = (next: ThemeMode) => setModeState(next);
    const reset = () => {
        setPaletteState("sky");
        setModeState("light");
    };
    return (
        <ThemePreferencesContext.Provider value={{ palette, mode, setPalette, setMode, reset }}>
            {children}
        </ThemePreferencesContext.Provider>
    );
}
export function useThemePreferences() {
    const context = useContext(ThemePreferencesContext);
    if (!context)
        throw new Error("useThemePreferences must be used within ThemePreferencesProvider");
    return context;
}

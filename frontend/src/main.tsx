import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { BrowserRouter } from "react-router";

import "@fontsource/urbanist/400.css";
import "@fontsource/urbanist/500.css";
import "@fontsource/urbanist/600.css";
import "@mantine/core/styles.css";
import "./tokens.css";
import "./index.css";

import { theme } from "./theme.ts";
import { App } from "./App.tsx";
import { ThemePreferencesProvider } from "./context/ThemePreferencesContext.tsx";

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <MantineProvider theme={theme}>
            <ThemePreferencesProvider><BrowserRouter><App /></BrowserRouter></ThemePreferencesProvider>
        </MantineProvider>
    </StrictMode>,
);

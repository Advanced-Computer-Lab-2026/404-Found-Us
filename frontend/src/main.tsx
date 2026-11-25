import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import "@fontsource/urbanist/400.css";
import "@fontsource/urbanist/500.css";
import "@fontsource/urbanist/600.css";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./tokens.css";
import "./index.css";

import { Notifications } from "@mantine/notifications";
import { cssVariablesResolver, theme } from "./theme.ts";
import { App } from "./App.tsx";
import { ThemePreferencesProvider } from "./context/ThemePreferencesContext.tsx";

const router = createBrowserRouter([
    {
        path: "*",
        element: <App />,
    },
]);

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
            <Notifications position="top-right" zIndex={2000} />
            <ThemePreferencesProvider>
                <RouterProvider router={router} />
            </ThemePreferencesProvider>
        </MantineProvider>
    </StrictMode>,
);
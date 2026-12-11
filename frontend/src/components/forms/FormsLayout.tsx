import { Box, MantineProvider, createTheme, type MantineColorsTuple } from "@mantine/core";
import { Outlet } from "react-router";
import "./forms.css";

const gucRed: MantineColorsTuple = [
    "#fff3f1",
    "#ffe2dc",
    "#ffc6bc",
    "#f69f91",
    "#e87060",
    "#d44838",
    "#bb3025",
    "#a5261c",
    "#842218",
    "#641d16",
];

const formsTheme = createTheme({ colors: { brand: gucRed }, primaryShade: 7 });

/** The university palette is active only while a forms route is mounted. */
export function FormsLayout() {
    return (
        <MantineProvider
            theme={formsTheme}
            cssVariablesSelector=":root:has(.guc-forms)"
            withGlobalClasses={false}
            cssVariablesResolver={() => ({
                variables: {},
                light: {
                    "--mantine-color-dimmed": "var(--mantine-color-gray-7)",
                    "--mantine-color-placeholder": "var(--mantine-color-gray-7)",
                },
                dark: {},
            })}
        >
            <Box className="guc-forms">
                <Outlet />
            </Box>
        </MantineProvider>
    );
}

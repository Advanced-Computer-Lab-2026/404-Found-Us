import { Box } from "@mantine/core";
import { Outlet } from "react-router";
import "./forms.css";

/** Loads forms styles while inheriting the portal's active theme, palette and color scheme. */
export function FormsLayout() {
    return (
        <Box className="guc-forms">
            <Outlet />
        </Box>
    );
}

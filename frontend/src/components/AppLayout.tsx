import { Box, Flex } from "@mantine/core";
import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar.tsx";

export function AppLayout() {
    return (
        <Flex bg="var(--app-canvas)" mih="100vh" gap={24} p={24}>
            <Sidebar />
            <Box style={{ flex: 1, minWidth: 0, position: "relative", zIndex: 0, display: "flex", flexDirection: "column" }}>
                <Outlet />
            </Box>
        </Flex>
    );
}

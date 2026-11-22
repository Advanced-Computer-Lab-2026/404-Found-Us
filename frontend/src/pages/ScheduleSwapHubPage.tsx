import { Stack, Tabs } from "@mantine/core";
import { useLocation, useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { SwapSchedulePage } from "./SwapSchedulePage.tsx";
import { OpenSwapRequestsPage } from "./OpenSwapRequestsPage.tsx";
import { MySwapRequestsPage } from "./MySwapRequestsPage.tsx";

const TAB_BY_PATH: Record<string, string> = {
    "/swap-schedule": "request",
    "/available-swaps": "available",
    "/my-swap-requests": "mine",
};

export function ScheduleSwapHubPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const activeTab = TAB_BY_PATH[location.pathname] ?? "request";

    function changeTab(value: string | null) {
        if (!value) return;
        const path =
            value === "available"
                ? "/available-swaps"
                : value === "mine"
                  ? "/my-swap-requests"
                  : "/swap-schedule";
        navigate(path);
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Schedule swaps"
                subtitle="Request, browse, and track whole-schedule swaps"
            />
            <Tabs value={activeTab} onChange={changeTab} keepMounted={false} variant="pills" radius="xl">
                <Tabs.List mb={18}>
                    <Tabs.Tab value="request">Request swap</Tabs.Tab>
                    <Tabs.Tab value="available">Available peer swaps</Tabs.Tab>
                    <Tabs.Tab value="mine">My swap requests</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="request">
                    <SwapSchedulePage embedded />
                </Tabs.Panel>
                <Tabs.Panel value="available">
                    <OpenSwapRequestsPage embedded />
                </Tabs.Panel>
                <Tabs.Panel value="mine">
                    <MySwapRequestsPage embedded />
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

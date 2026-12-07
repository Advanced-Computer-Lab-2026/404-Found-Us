import { Stack, Tabs } from "@mantine/core";
import { useLocation, useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { SponsorsTab } from "../components/rewards/SponsorsTab.tsx";
import { TasksTab } from "../components/rewards/TasksTab.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";

// Sponsor Rewards (extra feature), administrator side. One sidebar entry, one
// URL per tab like ScheduleSwapHubPage, so each tab can be linked and Back works.
// Review queue and Vouchers tabs come next.
const TABS = [
    { value: "tasks", path: "/rewards-admin", label: "Tasks" },
    { value: "sponsors", path: "/rewards-admin/sponsors", label: "Sponsors" },
] as const;

export function RewardsAdminPage() {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const active = TABS.find((tab) => tab.path === location.pathname)?.value ?? "tasks";

    if (user?.role !== "Administrator") {
        return <NoAccess text="Only administrators can manage sponsor rewards." />;
    }

    return (
        <Stack gap={16} style={{ flex: 1 }}>
            <AppHeader title="Sponsor rewards" />
            <Tabs
                value={active}
                onChange={(value) => {
                    const tab = TABS.find((entry) => entry.value === value);
                    if (tab) navigate(tab.path);
                }}
                color="brand"
                keepMounted={false}
            >
                <Tabs.List mb={12}>
                    {TABS.map((tab) => (
                        <Tabs.Tab key={tab.value} value={tab.value}>
                            {tab.label}
                        </Tabs.Tab>
                    ))}
                </Tabs.List>
                <Tabs.Panel value="tasks">
                    <TasksTab />
                </Tabs.Panel>
                <Tabs.Panel value="sponsors">
                    <SponsorsTab />
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

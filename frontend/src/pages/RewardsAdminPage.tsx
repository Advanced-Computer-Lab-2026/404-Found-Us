import { useEffect, useState } from "react";
import { Badge, Stack, Tabs } from "@mantine/core";
import { useLocation, useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { ReviewTab } from "../components/rewards/ReviewTab.tsx";
import { SponsorsTab } from "../components/rewards/SponsorsTab.tsx";
import { TasksTab } from "../components/rewards/TasksTab.tsx";
import { VouchersAdminTab } from "../components/rewards/VouchersAdminTab.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { getSubmissions } from "../api/rewards.ts";
import "../components/rewards/rewards.css";

// Sponsor Rewards (extra feature), administrator side. One sidebar entry, one
// URL per tab like ScheduleSwapHubPage, so each tab can be linked and Back works.
// Submissions come first: reviewing them is the work that waits on the administrator.
const TABS = [
    { value: "review", path: "/rewards-admin", label: "Submissions" },
    { value: "tasks", path: "/rewards-admin/tasks", label: "Tasks" },
    { value: "vouchers", path: "/rewards-admin/vouchers", label: "Vouchers" },
    { value: "sponsors", path: "/rewards-admin/sponsors", label: "Sponsors" },
] as const;

export function RewardsAdminPage() {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const active = TABS.find((tab) => tab.path === location.pathname)?.value ?? "review";
    const isAdmin = user?.role === "Administrator";
    // Shown on the Submissions tab even while another tab is open.
    const [pendingCount, setPendingCount] = useState<number | null>(null);

    useEffect(() => {
        if (!isAdmin) return;
        let cancelled = false;
        getSubmissions("pending", 1, 1)
            .then((result) => {
                if (!cancelled) setPendingCount(result.pagination.total);
            })
            .catch(() => {
                // The badge is a hint; the tab itself shows any error.
            });
        return () => {
            cancelled = true;
        };
    }, [isAdmin]);

    if (!isAdmin) {
        return <NoAccess text="Only administrators can manage sponsor rewards." />;
    }

    return (
        <Stack gap={16} style={{ flex: 1 }} className="rewards-page">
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
                        <Tabs.Tab
                            key={tab.value}
                            value={tab.value}
                            rightSection={
                                tab.value === "review" && pendingCount ? (
                                    <Badge size="sm" variant="light" color="orange" circle>
                                        {pendingCount}
                                    </Badge>
                                ) : undefined
                            }
                        >
                            {tab.label}
                        </Tabs.Tab>
                    ))}
                </Tabs.List>
                <Tabs.Panel value="review">
                    <ReviewTab onPendingCount={setPendingCount} />
                </Tabs.Panel>
                <Tabs.Panel value="tasks">
                    <TasksTab />
                </Tabs.Panel>
                <Tabs.Panel value="vouchers">
                    <VouchersAdminTab />
                </Tabs.Panel>
                <Tabs.Panel value="sponsors">
                    <SponsorsTab />
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

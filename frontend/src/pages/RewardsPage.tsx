import { useEffect, useState } from "react";
import { Stack, Tabs } from "@mantine/core";
import { useLocation, useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { EarnTasksTab } from "../components/rewards/EarnTasksTab.tsx";
import { HistoryTab } from "../components/rewards/HistoryTab.tsx";
import { VouchersTab } from "../components/rewards/VouchersTab.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { HomeStatStrip } from "../components/home/HomeParts.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { canSubmit, getPoints, getRewardTasks, type StudentRewardTask } from "../api/rewards.ts";
import { errorMessage } from "../utils/errors.ts";
import "../components/rewards/rewards.css";

// Sponsor Rewards (extra feature), student side. GUC's partner sponsors offer
// tasks; students earn points and spend them on vouchers. One URL per tab like
// ScheduleSwapHubPage.
const TABS = [
    { value: "earn", path: "/rewards", label: "Earn points" },
    { value: "vouchers", path: "/rewards/vouchers", label: "Vouchers" },
    { value: "history", path: "/rewards/history", label: "History" },
] as const;

const STUDENT_ROLES = ["Advising Student", "Normal Student"];

export function RewardsPage() {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const active = TABS.find((tab) => tab.path === location.pathname)?.value ?? "earn";
    const allowed = STUDENT_ROLES.includes(user?.role ?? "");

    const [balance, setBalance] = useState<number | null>(null);
    const [tasks, setTasks] = useState<StudentRewardTask[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Bumped by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        Promise.all([getRewardTasks(), getPoints(1, 1)])
            .then(([taskList, points]) => {
                if (cancelled) return;
                setTasks(taskList);
                setBalance(points.balance);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, reload]);

    if (!allowed) {
        return <NoAccess text="Sponsor rewards are for students." />;
    }

    function retry() {
        setError(null);
        setTasks(null);
        setReload((count) => count + 1);
    }

    const todo = tasks?.filter((task) => canSubmit(task.mySubmission)).length;
    const pending = tasks?.filter((task) => task.mySubmission?.status === "pending").length;

    return (
        <Stack gap={16} style={{ flex: 1 }} className="rewards-page">
            <AppHeader title="Rewards" />
            {/* The same figures strip as the home pages. */}
            <HomeStatStrip
                loading={balance === null && !error}
                stats={[
                    { key: "balance", label: "Points balance", value: balance },
                    { key: "todo", label: "Tasks available", value: todo },
                    { key: "pending", label: "Waiting for review", value: pending },
                ]}
            />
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
                <Tabs.Panel value="earn">
                    <EarnTasksTab tasks={tasks} error={error} onRetry={retry} />
                </Tabs.Panel>
                <Tabs.Panel value="vouchers">
                    <VouchersTab balance={balance} onBalance={setBalance} />
                </Tabs.Panel>
                <Tabs.Panel value="history">
                    <HistoryTab />
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

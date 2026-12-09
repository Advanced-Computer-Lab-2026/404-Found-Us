import { useEffect, useState, type ReactNode } from "react";
import { Stack } from "@mantine/core";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { TaskForm } from "../components/rewards/TasksTab.tsx";
import { VoucherForm } from "../components/rewards/VouchersAdminTab.tsx";
import { Panel } from "../components/ui/index.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { listSponsors, type Sponsor } from "../api/rewards.ts";
import { errorMessage } from "../utils/errors.ts";

/**
 * Sponsor Rewards: creating a task or a voucher has its own page, since a survey
 * can grow to many questions and a voucher to many codes. Editing stays a small
 * modal in the tab.
 */
function NewRewardPage({ title, children }: { title: string; children: ReactNode }) {
    const { user } = useAuth();
    if (user?.role !== "Administrator") {
        return <NoAccess text="Only administrators can manage sponsor rewards." />;
    }
    return (
        <Stack gap={16} style={{ flex: 1 }}>
            <AppHeader title={title} />
            {children}
        </Stack>
    );
}

export function RewardsNewTaskPage() {
    const navigate = useNavigate();
    const back = () => navigate("/rewards-admin/tasks");
    return (
        <NewRewardPage title="New task">
            <Panel>
                <TaskForm task={null} onCancel={back} onSaved={back} />
            </Panel>
        </NewRewardPage>
    );
}

export function RewardsNewVoucherPage() {
    return (
        <NewRewardPage title="New voucher">
            <NewVoucher />
        </NewRewardPage>
    );
}

/** A voucher belongs to a sponsor, so its form needs the sponsors loaded first. */
function NewVoucher() {
    const navigate = useNavigate();
    const back = () => navigate("/rewards-admin/vouchers");
    const [sponsors, setSponsors] = useState<Sponsor[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Bumped by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        listSponsors()
            .then((list) => {
                if (!cancelled) setSponsors(list);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    if (error) {
        return (
            <ErrorState
                message={error}
                onRetry={() => {
                    setError(null);
                    setReload((count) => count + 1);
                }}
            />
        );
    }
    if (sponsors === null) return <LoadingState />;
    return (
        <Panel>
            <VoucherForm voucher={null} sponsors={sponsors} onCancel={back} onSaved={back} />
        </Panel>
    );
}

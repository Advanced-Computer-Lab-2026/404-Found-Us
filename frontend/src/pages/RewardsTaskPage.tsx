import { useEffect, useState } from "react";
import { Button, Stack } from "@mantine/core";
import { useNavigate, useParams } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { TaskSubmitForm } from "../components/rewards/TaskSubmitForm.tsx";
import { Panel } from "../components/ui/index.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { canSubmit, getRewardTasks, type StudentRewardTask } from "../api/rewards.ts";
import { errorMessage } from "../utils/errors.ts";

const STUDENT_ROLES = ["Advising Student", "Normal Student"];

// Sponsor Rewards: a student takes a survey or sends an AI log on its own page,
// opened from Earn points. Back there afterwards, the balance loads fresh.
export function RewardsTaskPage() {
    const { user } = useAuth();
    const { id } = useParams();
    const navigate = useNavigate();
    const allowed = STUDENT_ROLES.includes(user?.role ?? "");
    // undefined while loading; null when the task is not open to this student.
    const [task, setTask] = useState<StudentRewardTask | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);
    // Bumped by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getRewardTasks()
            .then((tasks) => {
                if (!cancelled) setTask(tasks.find((entry) => entry.id === id) ?? null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, id, reload]);

    if (!allowed) return <NoAccess text="Sponsor rewards are for students." />;

    const backToTasks = () => navigate("/rewards");
    const back = (
        <Button variant="default" onClick={backToTasks}>
            Back to tasks
        </Button>
    );

    let body;
    if (error) {
        body = (
            <ErrorState
                message={error}
                onRetry={() => {
                    setError(null);
                    setReload((count) => count + 1);
                }}
            />
        );
    } else if (task === undefined) {
        body = <LoadingState />;
    } else if (task === null) {
        body = (
            <EmptyState
                framed
                title="This task isn't open"
                text="It may have closed or been taken down by the sponsor."
                action={back}
            />
        );
    } else if (!canSubmit(task.mySubmission)) {
        body = (
            <EmptyState
                framed
                title="You've already done this task"
                text={
                    task.mySubmission?.status === "pending"
                        ? "Your AI log is waiting for review."
                        : `You earned ${task.mySubmission?.pointsAwarded ?? task.points} points for it.`
                }
                action={back}
            />
        );
    } else {
        body = (
            <Panel>
                <TaskSubmitForm task={task} onCancel={backToTasks} onDone={backToTasks} />
            </Panel>
        );
    }

    return (
        <Stack gap={16} style={{ flex: 1 }}>
            <AppHeader title={task?.title ?? "Task"} />
            {body}
        </Stack>
    );
}

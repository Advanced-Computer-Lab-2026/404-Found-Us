import { useEffect, useState } from "react";
import { Paper, Stack } from "@mantine/core";
import { Navigate, useNavigate, useParams } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { TaskSubmitForm } from "../components/rewards/TaskSubmitForm.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { canSubmit, getRewardTasks, type StudentRewardTask } from "../api/rewards.ts";
import { errorMessage } from "../utils/errors.ts";
import { formLink } from "../utils/formLinks.ts";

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

    useEffect(() => {
        if (task?.form && canSubmit(task)) window.location.replace(formLink(task.form.publicId));
    }, [task]);

    if (!allowed) return <NoAccess text="Sponsor rewards are for students." />;

    const backToTasks = () => navigate("/rewards");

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
        body = <EmptyState framed title="This task isn't open" text="It may have closed." />;
    } else if (!canSubmit(task)) {
        // Already sent: the task list shows where it stands.
        return <Navigate to="/rewards" replace />;
    } else if (task.form) {
        body = <LoadingState label="Opening survey" />;
    } else {
        body = (
            <Paper p={20}>
                <TaskSubmitForm task={task} onCancel={backToTasks} onDone={backToTasks} />
            </Paper>
        );
    }

    return (
        <Stack gap={16} style={{ flex: 1 }}>
            <AppHeader title={task?.title ?? "Task"} />
            {body}
        </Stack>
    );
}

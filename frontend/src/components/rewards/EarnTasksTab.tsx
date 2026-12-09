import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Badge, Button, Select, Stack, Text } from "@mantine/core";
import { canSubmit, type StudentRewardTask } from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { closesSoon, closesText, TASK_STATES, taskState } from "./taskState.ts";
import "./rewards.css";

/** Under the title: the administrator's note, or that a log has to be sent again. */
function TaskNote({ task }: { task: StudentRewardTask }) {
    const note = task.mySubmission?.reviewNote;
    // "Send again" takes the place of the "Not approved" badge, so it is said here.
    if (canSubmit(task) && task.mySubmission) {
        return (
            <Text fz="xs" c="dimmed">
                <Text span inherit c="red.7">
                    Not approved
                </Text>
                {note && `: ${note}`}
            </Text>
        );
    }
    if (!note) return null;
    return (
        <Text fz="xs" c="dimmed">
            Admin's note: {note}
        </Text>
    );
}

/**
 * The open tasks, and closed ones the student has sent: what is still to do comes
 * first. A task that can be sent opens on its own page.
 */
export function EarnTasksTab({
    tasks,
    error,
    onRetry,
}: {
    tasks: StudentRewardTask[] | null;
    error: string | null;
    onRetry: () => void;
}) {
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [stateFilter, setStateFilter] = useState<string | null>(null);
    const [typeFilter, setTypeFilter] = useState<string | null>(null);

    const visible = useMemo(() => {
        if (!tasks) return null;
        const needle = search.trim().toLowerCase();
        return tasks.filter((task) => {
            if (stateFilter && taskState(task).value !== stateFilter) return false;
            if (typeFilter && task.type !== typeFilter) return false;
            return !needle || task.title.toLowerCase().includes(needle);
        });
    }, [tasks, search, stateFilter, typeFilter]);
    const filtered = search.trim() !== "" || stateFilter !== null || typeFilter !== null;

    function openTask(task: StudentRewardTask) {
        navigate(`/rewards/tasks/${task.id}`);
    }

    return (
        <Panel>
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={setSearch}
                    searchPlaceholder="Search by task"
                    active={filtered}
                    onClear={() => {
                        setSearch("");
                        setStateFilter(null);
                        setTypeFilter(null);
                    }}
                >
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        clearable
                        value={stateFilter}
                        data={TASK_STATES.map(({ value, label }) => ({ value, label }))}
                        onChange={setStateFilter}
                    />
                    <Select
                        label="Type"
                        placeholder="All types"
                        clearable
                        value={typeFilter}
                        data={[
                            { value: "survey", label: "Survey" },
                            { value: "ai_log", label: "AI log" },
                        ]}
                        onChange={setTypeFilter}
                    />
                </FilterBar>
                <div className="reward-table">
                    <DataTable<StudentRewardTask>
                        rows={visible}
                        rowKey={(task) => task.id}
                        error={error}
                        onRetry={onRetry}
                        noun="task"
                        pageSize={10}
                        minWidth={860}
                        resetKey={`${search}|${stateFilter}|${typeFilter}`}
                        defaultSort={{ key: "status", direction: "asc" }}
                        onRowClick={openTask}
                        rowClickable={canSubmit}
                        rowLabel={(task) => `Open ${task.title}`}
                        empty={
                            filtered
                                ? { title: "No tasks match", text: "Try other filters." }
                                : {
                                      title: "No tasks right now",
                                      text: "New surveys and AI logs will appear here.",
                                  }
                        }
                        columns={[
                            {
                                key: "title",
                                header: "Task",
                                align: "left",
                                width: "40%",
                                sort: (task) => task.title,
                                render: (task) => (
                                    <>
                                        <Text fz="sm" fw={600}>
                                            {task.title}
                                        </Text>
                                        <TaskNote task={task} />
                                    </>
                                ),
                            },
                            {
                                key: "type",
                                header: "Type",
                                width: "14%",
                                sort: (task) => task.type,
                                render: (task) => (
                                    <Badge
                                        variant="light"
                                        color={task.type === "survey" ? "brand" : "grape"}
                                    >
                                        {task.type === "survey" ? "Survey" : "AI log"}
                                    </Badge>
                                ),
                            },
                            {
                                key: "points",
                                header: "Points",
                                width: "12%",
                                nowrap: true,
                                sort: (task) => task.points,
                                render: (task) => (
                                    <Text fz="sm" fw={600} c="green.8">
                                        +{task.points}
                                    </Text>
                                ),
                            },
                            {
                                key: "closes",
                                header: "Closes",
                                width: "16%",
                                nowrap: true,
                                sort: (task) => task.endsAt ?? "",
                                render: (task) => (
                                    <Text fz="sm" c={closesSoon(task) ? "orange.8" : "dimmed"}>
                                        {closesText(task)}
                                    </Text>
                                ),
                            },
                            {
                                key: "status",
                                header: "Status",
                                width: "18%",
                                sort: (task) => TASK_STATES.indexOf(taskState(task)),
                                // One thing per row: what to do, or where it stands once sent.
                                render: (task) => {
                                    if (canSubmit(task)) {
                                        return (
                                            <Button
                                                variant="light"
                                                size="compact-xs"
                                                className="reward-status"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    openTask(task);
                                                }}
                                            >
                                                {task.mySubmission
                                                    ? "Send again"
                                                    : task.type === "survey"
                                                      ? "Take survey"
                                                      : "Send log"}
                                            </Button>
                                        );
                                    }
                                    const state = taskState(task);
                                    return (
                                        <StatusBadge
                                            className="reward-status"
                                            status={state.status}
                                            label={
                                                state.value === "approved"
                                                    ? `Earned +${task.mySubmission!.pointsAwarded}`
                                                    : state.label
                                            }
                                        />
                                    );
                                },
                            },
                        ]}
                    />
                </div>
            </Stack>
        </Panel>
    );
}

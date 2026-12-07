import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Badge, Button, Group, Select, Stack, Text } from "@mantine/core";
import { canSubmit, type MySubmission, type StudentRewardTask } from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { daysUntil, formatDate } from "../../utils/format.ts";
import "./rewards.css";

function closesText(endsAt: string | null): string {
    if (!endsAt) return "No end date";
    const days = daysUntil(endsAt);
    if (days === null) return formatDate(endsAt);
    if (days <= 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days <= 7) return `In ${days} days`;
    return formatDate(endsAt);
}

/** Where the student stands on a task, in the order the list puts them. */
const STATES = [
    { value: "todo", label: "To do", status: "current" },
    { value: "rejected", label: "Not approved", status: "rejected" },
    { value: "pending", label: "Waiting for review", status: "pending" },
    { value: "approved", label: "Earned", status: "approved" },
] as const;

function taskState(submission: MySubmission | null) {
    return STATES.find((state) => state.value === (submission?.status ?? "todo"))!;
}

/** Open sponsor tasks: what is still to do comes first. A task opens on its own page. */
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
            if (stateFilter && taskState(task.mySubmission).value !== stateFilter) return false;
            if (typeFilter && task.type !== typeFilter) return false;
            if (!needle) return true;
            return `${task.title} ${task.sponsor?.name ?? ""}`.toLowerCase().includes(needle);
        });
    }, [tasks, search, stateFilter, typeFilter]);
    const filtered = search.trim() !== "" || stateFilter !== null || typeFilter !== null;

    function openTask(task: StudentRewardTask) {
        // The survey or AI log opens on its own page.
        if (canSubmit(task.mySubmission)) navigate(`/rewards/tasks/${task.id}`);
    }

    return (
        <Panel>
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={setSearch}
                    searchPlaceholder="Search by task or sponsor"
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
                        data={STATES.map(({ value, label }) => ({ value, label }))}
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
                        rowLabel={(task) =>
                            canSubmit(task.mySubmission)
                                ? `Open ${task.title}`
                                : `${task.title}: ${taskState(task.mySubmission).label}`
                        }
                        empty={
                            filtered
                                ? { title: "No tasks match", text: "Try other filters." }
                                : {
                                      title: "No tasks right now",
                                      text: "New sponsor surveys and tasks will appear here.",
                                  }
                        }
                        columns={[
                            {
                                key: "title",
                                header: "Task",
                                align: "left",
                                width: "27%",
                                sort: (task) => task.title,
                                render: (task) => (
                                    <Text fz="sm" fw={600}>
                                        {task.title}
                                    </Text>
                                ),
                            },
                            {
                                key: "sponsor",
                                header: "Sponsor",
                                width: "16%",
                                sort: (task) => task.sponsor?.name ?? "",
                                render: (task) => (
                                    <Text fz="sm">{task.sponsor?.name ?? "Sponsor"}</Text>
                                ),
                            },
                            {
                                key: "type",
                                header: "Type",
                                width: "11%",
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
                                width: "9%",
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
                                width: "11%",
                                nowrap: true,
                                sort: (task) => task.endsAt ?? "",
                                render: (task) => {
                                    const soon =
                                        task.endsAt !== null &&
                                        (daysUntil(task.endsAt) ?? 99) <= 3 &&
                                        canSubmit(task.mySubmission);
                                    return (
                                        <Text fz="sm" c={soon ? "orange.8" : "dimmed"}>
                                            {closesText(task.endsAt)}
                                        </Text>
                                    );
                                },
                            },
                            {
                                key: "status",
                                header: "Status",
                                width: "14%",
                                sort: (task) => STATES.indexOf(taskState(task.mySubmission)),
                                render: (task) => {
                                    const state = taskState(task.mySubmission);
                                    return (
                                        <StatusBadge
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
                            {
                                key: "action",
                                header: "",
                                width: "12%",
                                render: (task) =>
                                    canSubmit(task.mySubmission) ? (
                                        <Group>
                                            <Button
                                                size="xs"
                                                // One width for all three labels, so the column lines up.
                                                w={112}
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
                                        </Group>
                                    ) : null,
                            },
                        ]}
                    />
                </div>
            </Stack>
        </Panel>
    );
}

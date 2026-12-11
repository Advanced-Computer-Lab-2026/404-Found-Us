import { Badge, Group, Progress, Select, Stack, Text, Tooltip } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { StatStrip } from "../components/ui/StatStrip.tsx";
import {
    getElectiveDashboard,
    type ElectiveDashboardFilters,
    type ElectiveDashboardRow,
} from "../api/electiveSelection.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

const DEFAULT_FILTERS: ElectiveDashboardFilters = { major: "", priority: "" };

const percent = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/** Green at or above the target, orange below it; brand when there is no target. */
function fillColor(row: ElectiveDashboardRow) {
    if (row.capacity > 0 && row.enrolled >= row.capacity) return "red";
    if (row.targetEnrollment === null) return "brand";
    return row.enrolled >= row.targetEnrollment ? "green" : "orange";
}

/**
 * Req 142 (Coordinator): enrollment per elective offering this term: seats,
 * students holding one, fill rate against the target, priority, and how many
 * students were recommended each elective against how many chose it.
 */
export function ElectiveEnrollmentPage() {
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS, []);
    const { data, error, reload, loading } = useLoad(
        () => getElectiveDashboard(applied),
        appliedKey,
    );
    const totals = data?.totals;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Elective enrollment" />

            {totals && (
                <StatStrip
                    items={[
                        { label: "Electives", value: totals.electives },
                        {
                            label: "Seats filled",
                            value: `${totals.enrolled} / ${totals.capacity}`,
                            tone: "green",
                        },
                        {
                            label: "Priority electives",
                            value: totals.priority,
                            tone: "brand",
                            onClick: () => setFilters({ priority: "priority" }),
                        },
                        {
                            label: "Below target",
                            value: totals.belowTarget,
                            tone: totals.belowTarget > 0 ? "orange" : "gray",
                        },
                    ]}
                />
            )}

            <FilterBar active={active} onClear={clear} filterCount={filterCount}>
                <Select
                    label="Major"
                    placeholder="All majors"
                    data={data?.options.majors ?? []}
                    clearable
                    value={filters.major || null}
                    onChange={(major) => setFilters({ major })}
                />
                <Select
                    label="Priority"
                    placeholder="All electives"
                    data={[
                        { value: "priority", label: "Priority electives" },
                        { value: "standard", label: "Other electives" },
                    ]}
                    clearable
                    value={filters.priority || null}
                    onChange={(priority) => setFilters({ priority })}
                />
            </FilterBar>

            <DataTable<ElectiveDashboardRow>
                rows={data?.rows}
                rowKey={(row) => row.offeringId}
                loading={loading}
                error={error}
                onRetry={reload}
                noun="elective"
                resetKey={appliedKey}
                minWidth={900}
                defaultSort={{ key: "elective", direction: "asc" }}
                empty={
                    active
                        ? {
                              title: "No electives match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No electives this term",
                              text: "Published elective offerings appear here.",
                          }
                }
                columns={[
                    {
                        key: "elective",
                        header: "Elective",
                        sort: (row) => row.courseCode,
                        render: (row) => (
                            <Stack gap={0}>
                                <Group gap={6} wrap="nowrap">
                                    <Text fz="sm" fw={600}>
                                        {row.courseCode}
                                    </Text>
                                    {row.isPriority && (
                                        <Badge size="xs" variant="light" color="brand">
                                            Priority
                                        </Badge>
                                    )}
                                </Group>
                                <Text fz="xs" c="dimmed">
                                    {row.courseName} · {row.creditHours} CH
                                </Text>
                            </Stack>
                        ),
                    },
                    {
                        key: "majors",
                        header: "Majors",
                        render: (row) => row.majors.join(", ") || "—",
                    },
                    {
                        key: "fill",
                        header: "Enrolled / seats",
                        width: 220,
                        sort: (row) => row.fillRate ?? -1,
                        render: (row) => (
                            <Stack gap={4}>
                                <Group justify="space-between" gap={8} wrap="nowrap">
                                    <Text fz="sm">
                                        {row.enrolled} / {row.capacity}
                                    </Text>
                                    <Text fz="sm" c="dimmed">
                                        {percent(row.fillRate)}
                                    </Text>
                                </Group>
                                <Progress
                                    value={(row.fillRate ?? 0) * 100}
                                    color={fillColor(row)}
                                    size="sm"
                                    aria-label={`${row.courseCode} ${percent(row.fillRate)} full`}
                                />
                            </Stack>
                        ),
                    },
                    {
                        key: "target",
                        header: "Target",
                        align: "center",
                        sort: (row) => row.targetEnrollment ?? -1,
                        render: (row) =>
                            row.targetEnrollment === null ? (
                                <Text c="dimmed" fz="sm">
                                    —
                                </Text>
                            ) : (
                                <Tooltip
                                    label={
                                        row.enrolled >= row.targetEnrollment
                                            ? "Target reached"
                                            : `${row.targetEnrollment - row.enrolled} short of the target`
                                    }
                                >
                                    <Text
                                        fz="sm"
                                        c={
                                            row.enrolled >= row.targetEnrollment
                                                ? undefined
                                                : "orange"
                                        }
                                    >
                                        {row.targetEnrollment}
                                    </Text>
                                </Tooltip>
                            ),
                    },
                    {
                        key: "recommended",
                        header: "Recommended",
                        align: "center",
                        sort: (row) => row.recommended,
                        render: (row) => row.recommended,
                    },
                    {
                        key: "chosen",
                        header: "Chosen",
                        align: "center",
                        sort: (row) => row.chosen,
                        render: (row) => row.chosen,
                    },
                ]}
            />
            <Text fz="xs" c="dimmed">
                Enrolled counts confirmed, approved and auto-assigned students. Recommended counts
                the students each elective is recommended to; chosen counts those who ranked it.
            </Text>
        </Stack>
    );
}

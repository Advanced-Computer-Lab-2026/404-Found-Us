import { useEffect, useState } from "react";
import { Alert, Button, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { AssignAdvisorModal } from "../components/AssignAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisorsInSystem,
    getAssignments,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";

const DEFAULT_FILTERS = { search: "" };

export function AdvisorAssignmentPage() {
    const { user } = useAuth();
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DEFAULT_FILTERS);
    const [students, setStudents] = useState<AssignmentRow[] | null>(null);
    const [advisors, setAdvisors] = useState<AdvisorSummary[]>([]);
    const [advisorsLoading, setAdvisorsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [advisorError, setAdvisorError] = useState<string | null>(null);
    const [selected, setSelected] = useState<AssignmentRow | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        getAssignments(applied.search.trim() || undefined)
            .then((data) => {
                if (cancelled) return;
                setStudents(data);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err, "Failed to load students."));
            });

        return () => {
            cancelled = true;
        };
    }, [applied.search, reloadKey]);

    useEffect(() => {
        let cancelled = false;
        getAdvisorsInSystem()
            .then((result) => {
                if (!cancelled) {
                    setAdvisors(result);
                    setAdvisorError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setAdvisorError(
                        err instanceof Error ? err.message : "Failed to load advisor workloads.",
                    );
                }
            })
            .finally(() => {
                if (!cancelled) setAdvisorsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [reloadKey]);

    const advisorWorkloads = [...advisors].sort((a, b) => {
        if (a.caseload === undefined) return b.caseload === undefined ? 0 : 1;
        if (b.caseload === undefined) return -1;
        return a.caseload - b.caseload;
    });
    const knownWorkloads = advisorWorkloads.filter(
        (advisor): advisor is AdvisorSummary & { caseload: number } =>
            advisor.caseload !== undefined,
    );
    const totalKnownAssigned = knownWorkloads.reduce(
        (total, advisor) => total + advisor.caseload,
        0,
    );
    const workloadComplete = knownWorkloads.length === advisors.length;
    const leastLoaded = knownWorkloads[0];
    const mostLoaded = knownWorkloads[knownWorkloads.length - 1];

    if (user?.role !== "Coordinator") {
        return <NoAccess text="Only coordinators can assign advisors." />;
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Assign advisors"
                subtitle="Assign or reassign an advisor to an advising student"
            />

            {advisorError && (
                <Alert color="red" title="Advisor workloads unavailable">
                    {advisorError}
                </Alert>
            )}

            <Paper withBorder radius="md" p="md">
                <Group justify="space-between" mb={10}>
                    <div>
                        <Text fw={600} fz="sm">
                            Advisor workload snapshot
                        </Text>
                        <Text c="dimmed" fz="xs">
                            Current assigned-student counts; no capacity limit is assumed.
                        </Text>
                    </div>
                </Group>
                <SimpleGrid cols={{ base: 1, md: 3 }} spacing="sm">
                    <div>
                        <Text fz="xs" c="dimmed">
                            Advisors
                        </Text>
                        <Text fw={600}>{advisorsLoading ? "Loading…" : advisors.length}</Text>
                    </div>
                    <div>
                        <Text fz="xs" c="dimmed">
                            Assigned students
                        </Text>
                        <Text fw={600}>
                            {advisorsLoading
                                ? "Loading…"
                                : workloadComplete
                                  ? totalKnownAssigned
                                  : `${totalKnownAssigned} known`}
                        </Text>
                    </div>
                    <div>
                        <Text fz="xs" c="dimmed">
                            Caseload range
                        </Text>
                        <Text fw={600}>
                            {advisorsLoading
                                ? "Loading…"
                                : leastLoaded && mostLoaded
                                  ? `${leastLoaded.fullName} · ${leastLoaded.caseload} to ${mostLoaded.fullName} · ${mostLoaded.caseload}${workloadComplete ? "" : " (known caseloads)"}`
                                  : "Unavailable"}
                        </Text>
                    </div>
                </SimpleGrid>
            </Paper>

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                active={active}
                onClear={clear}
            />
            <DataTable<AssignmentRow>
                rows={students}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={() => setReloadKey((key) => key + 1)}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={650}
                empty={
                    active
                        ? { title: "No advising students match your search" }
                        : { title: "No advising students yet" }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (student) => (
                            <PersonCell name={student.fullName} detail={student.email} />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        nowrap: true,
                        render: (student) => student.studentId,
                    },
                    {
                        key: "advisor",
                        header: "Current advisor",
                        render: (student) => {
                            if (!student.assignedAdvisor) return <Text c="dimmed">Unassigned</Text>;
                            const caseload = advisors.find(
                                (advisor) => advisor.id === student.assignedAdvisor?.id,
                            )?.caseload;
                            return (
                                <>
                                    <Text fz="sm">{student.assignedAdvisor.fullName}</Text>
                                    <Text fz="xs" c="dimmed">
                                        {caseload === undefined
                                            ? "Caseload unavailable"
                                            : `${caseload} student${caseload === 1 ? "" : "s"}`}
                                    </Text>
                                </>
                            );
                        },
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (student) => (
                            <Button size="xs" variant="light" onClick={() => setSelected(student)}>
                                {student.assignedAdvisor ? "Change advisor" : "Assign advisor"}
                            </Button>
                        ),
                    },
                ]}
            />

            <AssignAdvisorModal
                key={selected?.studentId ?? "none"}
                student={selected}
                advisors={advisors}
                onClose={() => setSelected(null)}
                onDone={(message) => {
                    showSuccess("Advisor assigned", message);
                    setSelected(null);
                    setAdvisorsLoading(true);
                    setReloadKey((key) => key + 1);
                }}
            />
        </Stack>
    );
}

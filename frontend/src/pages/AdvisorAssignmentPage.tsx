import { useEffect, useState } from "react";
import {
    Alert,
    Button,
    Group,
    Loader,
    Paper,
    SimpleGrid,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlertCircle, IconCheck, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { AssignAdvisorModal } from "../components/AssignAdvisorModal.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisorsInSystem,
    getAssignments,
    type AdvisorSummary,
    type AssignmentRow,
} from "../api/advisorManagement.ts";

export function AdvisorAssignmentPage() {
    const { user } = useAuth();
    const [search, setSearch] = useState("");
    const [students, setStudents] = useState<AssignmentRow[] | null>(null);
    const [advisors, setAdvisors] = useState<AdvisorSummary[]>([]);
    const [advisorsLoading, setAdvisorsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [advisorError, setAdvisorError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [selected, setSelected] = useState<AssignmentRow | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        const timer = window.setTimeout(async () => {
            try {
                const data = await getAssignments(search.trim() || undefined);
                if (!cancelled) {
                    setStudents(data);
                    setError(null);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load students.");
                }
            }
        }, 250);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [search, reloadKey]);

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
        return (
            <Alert color="red" icon={<IconAlertCircle size={18} />}>
                Only Coordinators can assign advisors.
            </Alert>
        );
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
                        <Text fw={600} fz={14}>
                            Advisor workload snapshot
                        </Text>
                        <Text c="dimmed" fz={12}>
                            Current assigned-student counts; no capacity limit is assumed.
                        </Text>
                    </div>
                </Group>
                <SimpleGrid cols={{ base: 1, md: 3 }} spacing="sm">
                    <div>
                        <Text fz={11} c="dimmed">
                            Advisors
                        </Text>
                        <Text fw={600}>{advisorsLoading ? "Loading…" : advisors.length}</Text>
                    </div>
                    <div>
                        <Text fz={11} c="dimmed">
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
                        <Text fz={11} c="dimmed">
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

            {notice && (
                <Alert
                    color="green"
                    icon={<IconCheck size={18} />}
                    withCloseButton
                    onClose={() => setNotice(null)}
                >
                    {notice}
                </Alert>
            )}

            <Paper
                bg="white"
                radius={24}
                p="lg"
                withBorder
                style={{ borderColor: "var(--mantine-color-gray-1)" }}
            >
                <Stack gap={18}>
                    <TextInput
                        aria-label="Search advising students"
                        placeholder="Search by student ID, name or email"
                        leftSection={<IconSearch size={18} />}
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                    />

                    {error && (
                        <Alert color="red" icon={<IconAlertCircle size={18} />}>
                            {error}
                        </Alert>
                    )}

                    {!error && students === null && <Loader color="brand" />}

                    {students !== null && students.length === 0 && (
                        <Text c="dimmed">No advising students match your search.</Text>
                    )}

                    {students !== null && students.length > 0 && (
                        <Table.ScrollContainer minWidth={650}>
                            <Table verticalSpacing="sm">
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Student</Table.Th>
                                        <Table.Th>ID</Table.Th>
                                        <Table.Th>Current advisor</Table.Th>
                                        <Table.Th />
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {students.map((student) => (
                                        <Table.Tr key={student.studentId}>
                                            <Table.Td>
                                                <Text fw={500} fz={14}>
                                                    {student.fullName}
                                                </Text>
                                                <Text fz={12} c="dimmed">
                                                    {student.email}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Text fz={14}>{student.studentId}</Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Text
                                                    fz={14}
                                                    c={
                                                        student.assignedAdvisor
                                                            ? undefined
                                                            : "dimmed"
                                                    }
                                                >
                                                    {student.assignedAdvisor?.fullName ??
                                                        "Unassigned"}
                                                </Text>
                                                {student.assignedAdvisor && (
                                                    <Text fz={11} c="dimmed">
                                                        {advisors.find(
                                                            (advisor) =>
                                                                advisor.id ===
                                                                student.assignedAdvisor?.id,
                                                        )?.caseload ?? "Caseload unavailable"}{" "}
                                                        {advisors.some(
                                                            (advisor) =>
                                                                advisor.id ===
                                                                    student.assignedAdvisor?.id &&
                                                                advisor.caseload !== undefined,
                                                        )
                                                            ? "students"
                                                            : ""}
                                                    </Text>
                                                )}
                                            </Table.Td>
                                            <Table.Td>
                                                <Button
                                                    size="xs"
                                                    variant="light"
                                                    onClick={() => setSelected(student)}
                                                >
                                                    {student.assignedAdvisor
                                                        ? "Change advisor"
                                                        : "Assign advisor"}
                                                </Button>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
                </Stack>
            </Paper>

            <AssignAdvisorModal
                key={selected?.studentId ?? "none"}
                student={selected}
                advisors={advisors}
                onClose={() => setSelected(null)}
                onDone={(message) => {
                    setNotice(message);
                    setSelected(null);
                    setAdvisorsLoading(true);
                    setReloadKey((key) => key + 1);
                }}
            />
        </Stack>
    );
}

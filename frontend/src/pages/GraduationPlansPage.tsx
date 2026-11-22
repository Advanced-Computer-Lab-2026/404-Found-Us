import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlertCircle, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { GraduationPlanTabs } from "../components/GraduationPlanTabs.tsx";
import { SortHeader } from "../components/tableSort.tsx";
import { useTableSort } from "../components/useTableSort.ts";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getGraduationPlanStudents,
    planStatusBadge,
    type PlanListStudent,
} from "../api/graduationPlans.ts";

const COLUMNS = "minmax(220px, 2fr) 120px 140px minmax(160px, 1.2fr) 150px";

function planStatus(student: PlanListStudent): { label: string; color: string } {
    return student.saved ? planStatusBadge(student.saved) : { label: "Not started", color: "blue" };
}

function actionLabel(student: PlanListStudent): string {
    if (!student.saved) return "Create plan";
    if (student.saved.status !== "draft") return "View plan";
    // Rejected by the Coordinator (Req 113): back with a note to act on.
    return student.saved.lastReview?.outcome === "rejected" ? "Fix and resubmit" : "Continue plan";
}

function formatDate(value: string): string {
    return new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

/** The advisor's 8th-semester students, each with a shortcut to their graduation plan. */
export function GraduationPlansPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const allowed = user?.role === "Advisor";

    const [students, setStudents] = useState<PlanListStudent[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getGraduationPlanStudents()
            .then((data) => {
                if (!cancelled) setStudents(data);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Failed to load students.");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [allowed]);

    const shown = useMemo(() => {
        const query = search.trim().toLowerCase();
        return (students ?? []).filter(
            (s) =>
                !query ||
                s.fullName.toLowerCase().includes(query) ||
                s.studentId.toLowerCase().includes(query) ||
                s.email.toLowerCase().includes(query),
        );
    }, [students, search]);

    // Click a column header to sort; by name by default.
    const { sorted, sortKey, direction, toggle } = useTableSort(
        shown,
        {
            student: (s) => s.fullName,
            id: (s) => s.studentId,
            major: (s) => `${s.major} ${s.currentSemester}`,
            plan: (s) => planStatus(s).label,
        },
        { key: "student", direction: "asc" },
    );
    const headers: { label: string; key?: Parameters<typeof toggle>[0] }[] = [
        { label: "Student", key: "student" },
        { label: "ID", key: "id" },
        { label: "Major · Sem", key: "major" },
        { label: "Graduation plan", key: "plan" },
        { label: "" },
    ];

    function openPlan(student: PlanListStudent) {
        navigate(`/advising-students/${encodeURIComponent(student.studentId)}/graduation-plan`);
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Graduation plans"
                subtitle="Your assigned advising students in their 8th semester"
            />

            {!allowed && <Alert color="red">Only advisors can create graduation plans.</Alert>}

            {allowed && (
                <Paper
                    bg="white"
                    radius={24}
                    p="lg"
                    withBorder
                    style={{ borderColor: "var(--mantine-color-gray-1)" }}
                >
                    <Stack gap={18}>
                        <TextInput
                            placeholder="Search by student ID, name or email"
                            leftSection={<IconSearch size={18} />}
                            value={search}
                            onChange={(event) => setSearch(event.currentTarget.value)}
                            radius={14}
                            // Normal height: there are no filter boxes beside it to line up with.
                            styles={{
                                input: {
                                    height: 44,
                                    borderColor: "var(--mantine-color-gray-3)",
                                },
                            }}
                        />

                        <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                            <GraduationPlanTabs active="/graduation-plans" />
                            <Text fz={14} c="dimmed">
                                Showing {shown.length} of {students?.length ?? 0}
                            </Text>
                        </Flex>

                        <Box
                            style={{
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 18,
                                overflowX: "auto",
                            }}
                        >
                            {!students && !error && (
                                <Box ta="center" py={50}>
                                    <Loader color="brand" />
                                </Box>
                            )}

                            {error && (
                                <Box p="lg">
                                    <Alert
                                        icon={<IconAlertCircle size={18} />}
                                        color="red"
                                        title="Unable to load students"
                                    >
                                        {error}
                                    </Alert>
                                </Box>
                            )}

                            {students && shown.length === 0 && (
                                <Box ta="center" py={50}>
                                    <Text c="dimmed">
                                        {students.length === 0
                                            ? "None of your advising students is in their 8th semester."
                                            : "No students match your search."}
                                    </Text>
                                </Box>
                            )}

                            {shown.length > 0 && (
                                <Box miw={800}>
                                    <Box
                                        px="lg"
                                        h={48}
                                        bg="gray.0"
                                        style={{
                                            borderBottom: "1px solid var(--mantine-color-gray-2)",
                                            display: "grid",
                                            gridTemplateColumns: COLUMNS,
                                            alignItems: "center",
                                            columnGap: 12,
                                        }}
                                    >
                                        {headers.map((header, index) => (
                                            <SortHeader
                                                key={index}
                                                label={header.label}
                                                active={header.key === sortKey}
                                                direction={direction}
                                                onSort={header.key ? () => toggle(header.key!) : undefined}
                                            />
                                        ))}
                                    </Box>

                                    {sorted.map((student, index) => (
                                        <StudentRow
                                            key={student.studentId}
                                            student={student}
                                            last={index === sorted.length - 1}
                                            onOpen={() => openPlan(student)}
                                        />
                                    ))}
                                </Box>
                            )}
                        </Box>
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}

function StudentRow({
    student,
    last,
    onOpen,
}: {
    student: PlanListStudent;
    last: boolean;
    onOpen: () => void;
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
    const status = planStatus(student);
    const when = student.saved?.submittedAt ?? student.saved?.savedAt;

    return (
        // Like the Advising students list, the whole row opens the plan.
        <Box
            px="lg"
            py={16}
            onClick={onOpen}
            style={{
                borderBottom: last ? undefined : "1px solid var(--mantine-color-gray-2)",
                cursor: "pointer",
                display: "grid",
                gridTemplateColumns: COLUMNS,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                <Flex
                    w={44}
                    h={44}
                    align="center"
                    justify="center"
                    style={{
                        borderRadius: "50%",
                        background: "var(--mantine-color-brand-0)",
                        flexShrink: 0,
                    }}
                >
                    <Text fw={600} fz={15} c="brand">
                        {initials}
                    </Text>
                </Flex>
                <Box miw={0}>
                    <Text fw={600} fz={16} truncate>
                        {student.fullName}
                    </Text>
                    <Text fz={14} c="dimmed" mt={2} truncate>
                        {student.email}
                    </Text>
                </Box>
            </Flex>

            <Text fz={15} fw={500}>
                {student.studentId}
            </Text>

            <Text fz={15} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {student.major} · Sem {student.currentSemester}
            </Text>

            <Box>
                <Badge variant="light" radius="xl" size="lg" color={status.color} tt="none" fw={500}>
                    {status.label}
                </Badge>
                {when && (
                    <Text fz={13} c="dimmed" mt={4}>
                        {student.saved && student.saved.status !== "draft" ? "Submitted" : "Saved"}{" "}
                        {formatDate(when)}
                    </Text>
                )}
            </Box>

            <Flex justify="flex-end">
                <Button
                    variant={student.saved ? "light" : "filled"}
                    color="brand"
                    radius="md"
                    onClick={(event) => {
                        // The row opens it too; once is enough.
                        event.stopPropagation();
                        onOpen();
                    }}
                >
                    {actionLabel(student)}
                </Button>
            </Flex>
        </Box>
    );
}

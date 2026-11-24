import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    Table,
    Tabs,
    Stack,
    Text,
} from "@mantine/core";
import { IconAlertCircle, IconChevronLeft, IconFileText } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisingStudentAcademicHistory,
    type AdvisingStudentAcademicHistory,
} from "../api/advisors.ts";

function formatOptionalNumber(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return String(value);
}

function formatGpa(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return value.toFixed(2);
}

export function AcademicHistoryPage() {
    const navigate = useNavigate();
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const { user } = useAuth();

    const resolvedStudentId = useMemo(() => {
        if (routeStudentId) {
            return routeStudentId;
        }

        if (user?.role === "Advising Student" && user.studentId) {
            return user.studentId;
        }

        return null;
    }, [routeStudentId, user?.role, user?.studentId]);

    const [history, setHistory] = useState<AdvisingStudentAcademicHistory | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const isStaffView = user?.role === "Advisor" || user?.role === "Coordinator";

    useEffect(() => {
        if (!resolvedStudentId) {
            setLoading(false);
            setError("No student selected.");
            return;
        }

        const id = resolvedStudentId;
        let cancelled = false;

        async function loadHistory() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentAcademicHistory(id);

                if (!cancelled) {
                    setHistory(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error ? err.message : "Failed to load academic history.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadHistory();

        return () => {
            cancelled = true;
        };
    }, [resolvedStudentId]);

    function handleBack() {
        if (user?.role === "Advisor" && resolvedStudentId) {
            navigate(`/advising-students/${encodeURIComponent(resolvedStudentId)}`);
            return;
        }

        if (user?.role === "Coordinator") {
            navigate("/advising-history");
            return;
        }

        navigate("/profile");
    }

    // Req 55: open this student's transcript
    function handleViewTranscript() {
        if (isStaffView && resolvedStudentId) {
            navigate(`/advising-students/${encodeURIComponent(resolvedStudentId)}/transcript`);
            return;
        }

        navigate("/transcript");
    }

    function backLabel() {
        if (user?.role === "Advisor") {
            return "Student details";
        }

        if (user?.role === "Coordinator") {
            return "Advising history";
        }

        return "My profile";
    }

    return (
        <Stack gap={20}>
            <Stack gap={8} align="flex-start">
                {/* Students open this page from the sidebar; staff come from a student's details. */}
                {isStaffView && (
                    <Button
                        variant="subtle"
                        color="brand"
                        size="compact-md"
                        leftSection={<IconChevronLeft size={18} />}
                        onClick={handleBack}
                        styles={{ root: { paddingLeft: 0 } }}
                    >
                        {backLabel()}
                    </Button>
                )}

                <AppHeader
                    title="Academic History"
                    subtitle="Completed, current, and remaining curriculum courses"
                />
            </Stack>

            {loading && (
                <Flex justify="center" py={60}>
                    <Loader color="brand" />
                </Flex>
            )}

            {error && !loading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load academic history"
                >
                    {error}
                </Alert>
            )}

            {!loading && !error && history && (
                <>
                    <SummaryCard
                        history={history}
                        onViewTranscript={resolvedStudentId ? handleViewTranscript : undefined}
                    />
                    <CourseTabs history={history} />
                </>
            )}
        </Stack>
    );
}

/** 5c: one row with the student, their key numbers and the transcript link. */
function SummaryCard({
    history,
    onViewTranscript,
}: {
    history: AdvisingStudentAcademicHistory;
    onViewTranscript?: () => void;
}) {
    return (
        <Paper radius={24} p="16px 22px">
            <Flex align="center" gap={24} wrap="wrap">
                <Box miw={200}>
                    <Text fw={600} fz={18}>
                        {history.fullName}
                    </Text>
                    <Text fz={12} c="dimmed">
                        {history.studentId} · {history.major}
                    </Text>
                </Box>

                <SummaryField label="Assigned advisor">
                    {history.assignedAdvisor?.fullName ?? "Unassigned"}
                </SummaryField>
                <SummaryField label="Major">{history.major}</SummaryField>
                <SummaryField label="GPA">{formatGpa(history.gpa)}</SummaryField>
                <SummaryField label="Completed hours">
                    {formatOptionalNumber(history.completedHours)}
                </SummaryField>
                <SummaryField label="Current semester">Sem {history.currentSemester}</SummaryField>

                {onViewTranscript && (
                    <Button
                        ml="auto"
                        variant="light"
                        color="brand"
                        radius="md"
                        leftSection={<IconFileText size={18} />}
                        onClick={onViewTranscript}
                    >
                        View transcript
                    </Button>
                )}
            </Flex>
        </Paper>
    );
}

function SummaryField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box pl={22} style={{ borderLeft: "1px solid var(--mantine-color-gray-2)" }}>
            <Text fz={11} c="dimmed">
                {label}
            </Text>
            <Text fz={15} fw={700}>
                {children}
            </Text>
        </Box>
    );
}

type CourseTab = "completed" | "current" | "remaining" | "failed";

function gradeColor(grade: string): string {
    if (grade.startsWith("F")) return "red";
    if (grade.startsWith("D")) return "orange";
    return "blue";
}

/** 5c: one tab per course group, each a single full-width table. */
function CourseTabs({ history }: { history: AdvisingStudentAcademicHistory }) {
    const [tab, setTab] = useState<CourseTab>("completed");
    const failed = history.failedCourses ?? [];

    const tabs: { value: CourseTab; label: string; count: number }[] = [
        { value: "completed", label: "Completed", count: history.completedCourses.length },
        { value: "current", label: "Current", count: history.currentCourses.length },
        { value: "remaining", label: "Remaining", count: history.remainingCourses.length },
        { value: "failed", label: "Failed", count: failed.length },
    ];

    return (
        <Tabs
            value={tab}
            onChange={(value) => value && setTab(value as CourseTab)}
            variant="pills"
            radius="xl"
        >
            <Tabs.List mb={14}>
                {tabs.map((item) => (
                    <Tabs.Tab
                        key={item.value}
                        value={item.value}
                        color={item.value === "failed" && item.count > 0 ? "red" : undefined}
                    >
                        {item.label} · {item.count}
                    </Tabs.Tab>
                ))}
            </Tabs.List>

            <Paper radius={24} p="6px 24px 12px">
                <Tabs.Panel value="completed">
                    <CourseTable
                        columns={["Course", "Name", "Credit hrs", "Term", "Grade"]}
                        empty="No completed courses yet."
                        rows={history.completedCourses.map((course) => [
                            course.courseCode,
                            course.courseName,
                            course.creditHours,
                            course.termName ?? "—",
                            course.grade ? (
                                <Badge variant="light" radius="sm" color={gradeColor(course.grade)}>
                                    {course.grade}
                                </Badge>
                            ) : (
                                "—"
                            ),
                        ])}
                    />
                </Tabs.Panel>

                <Tabs.Panel value="current">
                    <CourseTable
                        columns={["Course", "Name", "Credit hrs"]}
                        empty="No current courses this term."
                        rows={history.currentCourses.map((course) => [
                            course.courseCode,
                            course.courseName,
                            course.creditHours,
                        ])}
                    />
                </Tabs.Panel>

                <Tabs.Panel value="remaining">
                    <CourseTable
                        columns={["Course", "Name", "Credit hrs", "Prerequisites", "Offered"]}
                        empty="No remaining courses in the catalogue for this major."
                        rows={history.remainingCourses.map((course) => [
                            course.courseCode,
                            course.courseName,
                            course.creditHours,
                            course.prerequisites.length > 0
                                ? course.prerequisites.join(", ")
                                : "None",
                            <Badge
                                variant="light"
                                radius="xl"
                                color={course.offeringSeason === "Winter" ? "cyan" : "green"}
                            >
                                {course.offeringSeason}
                            </Badge>,
                        ])}
                    />
                </Tabs.Panel>

                <Tabs.Panel value="failed">
                    <CourseTable
                        columns={["Course", "Name", "Credit hrs", "Term", "Result"]}
                        empty="No failed or unattended courses."
                        rows={failed.map((course) => [
                            course.courseCode,
                            course.courseName,
                            course.creditHours,
                            course.termName ?? "—",
                            <Badge variant="light" radius="sm" color="red">
                                {course.status === "unattended"
                                    ? "Not attended"
                                    : `Failed${course.grade ? ` · ${course.grade}` : ""}`}
                            </Badge>,
                        ])}
                    />
                </Tabs.Panel>
            </Paper>
        </Tabs>
    );
}

function CourseTable({
    columns,
    rows,
    empty,
}: {
    columns: string[];
    rows: ReactNode[][];
    empty: string;
}) {
    if (rows.length === 0) {
        return (
            <Text fz={14} c="dimmed" py={20}>
                {empty}
            </Text>
        );
    }

    return (
        <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing={9} horizontalSpacing={0} highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        {columns.map((column) => (
                            <Table.Th
                                key={column}
                                fz={12}
                                c="dimmed"
                                tt="uppercase"
                                style={{ letterSpacing: 0.3 }}
                            >
                                {column}
                            </Table.Th>
                        ))}
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map((cells, rowIndex) => (
                        <Table.Tr key={`${String(cells[0])}-${rowIndex}`}>
                            {cells.map((cell, cellIndex) => (
                                <Table.Td
                                    key={cellIndex}
                                    fz={14}
                                    fw={cellIndex === 0 ? 700 : undefined}
                                    c={
                                        cellIndex >= 2 && typeof cell !== "object"
                                            ? "dimmed"
                                            : undefined
                                    }
                                >
                                    {cell}
                                </Table.Td>
                            ))}
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}

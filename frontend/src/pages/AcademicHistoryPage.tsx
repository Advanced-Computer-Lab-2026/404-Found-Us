import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useLocation, useParams, useSearchParams } from "react-router";
import { Alert, Avatar, Badge, Box, Group, Paper, Table, Tabs, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconBooks, IconCircleCheck } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisingStudentAcademicHistory,
    type AdvisingStudentAcademicHistory,
} from "../api/advisors.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { formatGpa, formatOptionalNumber, initials } from "../utils/format.ts";
import { Paged } from "../components/ui/Paged.tsx";
import { TranscriptContent } from "./TranscriptPage.tsx";

// One row of tabs: the transcript first, then each group of courses.
const RECORD_TABS = ["transcript", "completed", "current", "remaining", "failed"] as const;
type RecordTab = (typeof RECORD_TABS)[number];
type CourseGroup = Exclude<RecordTab, "transcript">;

const TAB_LABELS: Record<RecordTab, string> = {
    transcript: "Transcript",
    completed: "Completed",
    current: "Current",
    remaining: "Remaining",
    failed: "Failed",
};

function isRecordTab(value: string | null): value is RecordTab {
    return (RECORD_TABS as readonly string[]).includes(value ?? "");
}

/**
 * Req 54, 55 and 56 on one page: a short summary of the student, then one row
 * of tabs (the transcript, then completed, current, remaining and failed
 * courses). The tab is kept in the URL (?tab=completed); the first tab needs
 * none. Opened from a student's details page, which has its own Transcript tab,
 * it shows only the courses.
 */
export function AcademicHistoryPage() {
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const [params, setParams] = useSearchParams();
    const { user } = useAuth();

    // Opened from a student's details page, whose own Transcript tab shows it:
    // here only the courses. A student's own record keeps the transcript.
    const { pathname } = useLocation();
    const withTranscript = !pathname.startsWith("/advising-students/");
    const shownTabs: readonly RecordTab[] = withTranscript
        ? RECORD_TABS
        : RECORD_TABS.filter((value) => value !== "transcript");
    const firstTab: RecordTab = withTranscript ? "transcript" : "completed";

    const requested = params.get("tab");
    const tab: RecordTab =
        isRecordTab(requested) && shownTabs.includes(requested) ? requested : firstTab;

    function selectTab(value: string | null) {
        if (!isRecordTab(value)) return;
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (value === firstTab) next.delete("tab");
                else next.set("tab", value);
                return next;
            },
            { replace: true },
        );
    }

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

    useEffect(() => {
        // Without a student there is nothing to load; the render says so below.
        if (!resolvedStudentId) return;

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

    // Worked out here rather than stored from the effect.
    const showLoading = Boolean(resolvedStudentId) && loading;
    const shownError = resolvedStudentId ? error : "No student selected.";

    return (
        <Stack gap={20}>
            <AppHeader title="Academic history" subtitle="Courses, grades and transcript" />

            {showLoading && <LoadingState variant="list" />}

            {shownError && !showLoading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load academic history"
                >
                    {shownError}
                </Alert>
            )}

            {!showLoading && !shownError && history && resolvedStudentId && (
                <>
                    {/* Whose record it is, always above the tabs (the graduation plan's student card). */}
                    <StudentCard history={history} />

                    <Tabs value={tab} onChange={selectTab} color="brand" keepMounted={false}>
                        <Tabs.List mb={16}>
                            {shownTabs.map((value) => (
                                <Tabs.Tab key={value} value={value}>
                                    {TAB_LABELS[value]}
                                </Tabs.Tab>
                            ))}
                        </Tabs.List>
                        {withTranscript && (
                            <Tabs.Panel value="transcript">
                                <TranscriptContent studentId={resolvedStudentId} />
                            </Tabs.Panel>
                        )}
                        {RECORD_TABS.filter((value) => value !== "transcript").map((value) => (
                            <Tabs.Panel key={value} value={value}>
                                <CoursePanel history={history} group={value as CourseGroup} />
                            </Tabs.Panel>
                        ))}
                    </Tabs>
                </>
            )}
        </Stack>
    );
}

/**
 * Req 54: the student and their advisor, major, GPA, completed hours and semester,
 * in the same card as the graduation plan's student strip: avatar, name, then the
 * figures in grey. It sits above the tabs so it stays on every tab.
 */
function StudentCard({ history }: { history: AdvisingStudentAcademicHistory }) {
    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            {/* Who on the left, how they're doing on the right. */}
            <Group justify="space-between" align="center" gap={20} wrap="wrap">
                <Group gap={12} wrap="nowrap" miw={0}>
                    <Avatar color="brand" radius="xl" size={48} aria-hidden>
                        {initials(history.fullName)}
                    </Avatar>
                    <Box miw={0}>
                        <Text fz="lg" fw={700} lh={1.3}>
                            {history.fullName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {history.studentId} · {history.major} · Semester{" "}
                            {history.currentSemester}
                        </Text>
                    </Box>
                </Group>

                {/* Each figure centred over its value, a little more space between them. */}
                <Group gap={44} wrap="wrap" justify="center" align="center">
                    {(
                        [
                            ["GPA", formatGpa(history.gpa)],
                            ["Completed hours", formatOptionalNumber(history.completedHours)],
                            ["Advisor", history.assignedAdvisor?.fullName ?? "Unassigned"],
                        ] as const
                    ).map(([label, value]) => (
                        <Box key={label} ta="center">
                            <Text fz="xs" c="dimmed">
                                {label}
                            </Text>
                            <Text fz="md" fw={600}>
                                {value}
                            </Text>
                        </Box>
                    ))}
                </Group>
            </Group>
        </Paper>
    );
}

function gradeColor(grade: string): string {
    if (grade.startsWith("F")) return "red";
    if (grade.startsWith("D")) return "orange";
    return "brand";
}

/** 5c: one group of courses, as the page's tab of the same name shows it. */
function CoursePanel({
    history,
    group,
}: {
    history: AdvisingStudentAcademicHistory;
    group: CourseGroup;
}) {
    const failed = history.failedCourses ?? [];

    if (group === "completed") {
        return (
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
        );
    }

    if (group === "current") {
        return (
            <CourseTable
                columns={["Course", "Name", "Credit hrs"]}
                empty="No current courses this term."
                rows={history.currentCourses.map((course) => [
                    course.courseCode,
                    course.courseName,
                    course.creditHours,
                ])}
            />
        );
    }

    if (group === "remaining") {
        return (
            <CourseTable
                columns={["Course", "Name", "Credit hrs", "Prerequisites", "Offered"]}
                empty="No remaining courses in the catalogue for this major."
                rows={history.remainingCourses.map((course) => [
                    course.courseCode,
                    course.courseName,
                    course.creditHours,
                    course.prerequisites.length > 0 ? course.prerequisites.join(", ") : "None",
                    <Badge
                        variant="light"
                        radius="xl"
                        color={course.offeringSeason === "Winter" ? "brand" : "green"}
                    >
                        {course.offeringSeason}
                    </Badge>,
                ])}
            />
        );
    }

    return (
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
        // No failed courses is good news, so that one gets a green check.
        const good = empty.startsWith("No failed");
        return (
            <Stack align="center" gap={8} py={36} ta="center">
                <Box
                    w={44}
                    h={44}
                    bg={good ? "green.0" : "brand.0"}
                    c={good ? "green.7" : "brand.7"}
                    style={{ borderRadius: "50%", display: "grid", placeItems: "center" }}
                    aria-hidden
                >
                    {good ? (
                        <IconCircleCheck size={22} stroke={1.75} />
                    ) : (
                        <IconBooks size={22} stroke={1.75} />
                    )}
                </Box>
                <Text fz="md" fw={500} maw={360}>
                    {empty}
                </Text>
            </Stack>
        );
    }

    return (
        <Paged items={rows} noun="course">
            {(shown) => (
                <Table.ScrollContainer minWidth={640}>
                    <Table verticalSpacing={9} horizontalSpacing={0} highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                {columns.map((column) => (
                                    <Table.Th
                                        key={column}
                                        ta={column === "Name" ? "left" : undefined}
                                    >
                                        {column}
                                    </Table.Th>
                                ))}
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {shown.map((cells, rowIndex) => (
                                <Table.Tr key={`${String(cells[0])}-${rowIndex}`}>
                                    {cells.map((cell, cellIndex) => (
                                        <Table.Td
                                            key={cellIndex}
                                            ta={columns[cellIndex] === "Name" ? "left" : undefined}
                                            fz="sm"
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
            )}
        </Paged>
    );
}

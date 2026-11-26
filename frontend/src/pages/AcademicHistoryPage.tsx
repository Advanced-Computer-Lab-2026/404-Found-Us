import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useParams, useSearchParams } from "react-router";
import { Alert, Badge, Group, Table, Tabs, Stack, Text } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisingStudentAcademicHistory,
    type AdvisingStudentAcademicHistory,
} from "../api/advisors.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { formatGpa, formatOptionalNumber } from "../utils/format.ts";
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
 * courses). The tab is kept in the URL (?tab=completed); the transcript, the
 * default, needs none, and the old /transcript links land on it.
 */
export function AcademicHistoryPage() {
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const [params, setParams] = useSearchParams();
    const { user } = useAuth();
    // An advisor or coordinator looking at someone else's record.
    const isStaff = user?.role !== "Advising Student";

    const requested = params.get("tab");
    const tab: RecordTab = isRecordTab(requested) ? requested : "transcript";

    function selectTab(value: string | null) {
        if (!isRecordTab(value)) return;
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (value === "transcript") next.delete("tab");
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
            <AppHeader title="Academic record" subtitle="Courses, grades and transcript" />

            {showLoading && <LoadingState variant="list" />}

            {shownError && !showLoading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load academic record"
                >
                    {shownError}
                </Alert>
            )}

            {!showLoading && !shownError && history && resolvedStudentId && (
                <>
                    {/* Staff see whose record this is on every tab; the student knows. */}
                    {isStaff && (
                        <Text fz="sm" c="dimmed">
                            <Text span inherit fw={600} c="var(--mantine-color-text)">
                                {history.fullName}
                            </Text>{" "}
                            {history.studentId}
                        </Text>
                    )}

                    <Tabs value={tab} onChange={selectTab} color="brand" keepMounted={false}>
                        <Tabs.List mb={16}>
                            {RECORD_TABS.map((value) => (
                                <Tabs.Tab key={value} value={value}>
                                    {TAB_LABELS[value]}
                                </Tabs.Tab>
                            ))}
                        </Tabs.List>
                        <Tabs.Panel value="transcript">
                            <TranscriptContent studentId={resolvedStudentId} />
                        </Tabs.Panel>
                        {RECORD_TABS.filter((value) => value !== "transcript").map((value) => (
                            <Tabs.Panel key={value} value={value}>
                                {/* Req 54 asks for these facts with the course history
                                    (not the transcript), so they sit inside the course
                                    tabs and the tab bar never moves. */}
                                <Stack gap={16}>
                                    <RecordFacts history={history} />
                                    <CoursePanel
                                        history={history}
                                        group={value as CourseGroup}
                                    />
                                </Stack>
                            </Tabs.Panel>
                        ))}
                    </Tabs>
                </>
            )}
        </Stack>
    );
}

/**
 * Req 54: the student's advisor, major, GPA, completed hours and semester, each
 * label above its value with a thin line between, like the profile's figures
 * but without a card, so the course table stays the focus.
 */
function RecordFacts({ history }: { history: AdvisingStudentAcademicHistory }) {
    const facts: [string, ReactNode][] = [
        ["Advisor", history.assignedAdvisor?.fullName ?? "Unassigned"],
        ["Major", history.major],
        ["GPA", formatGpa(history.gpa)],
        ["Completed hours", formatOptionalNumber(history.completedHours)],
        ["Semester", history.currentSemester],
    ];

    return (
        <Group gap={0} wrap="wrap">
            {facts.map(([label, value], index) => (
                <Stack
                    key={label}
                    gap={2}
                    px={20}
                    pl={index === 0 ? 0 : 20}
                    style={
                        index === 0
                            ? undefined
                            : { borderLeft: "1px solid var(--mantine-color-gray-3)" }
                    }
                >
                    <Text fz="xs" c="dimmed">
                        {label}
                    </Text>
                    <Text fz="sm" fw={600}>
                        {value}
                    </Text>
                </Stack>
            ))}
        </Group>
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
        return (
            <Text fz="sm" c="dimmed" py={20}>
                {empty}
            </Text>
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

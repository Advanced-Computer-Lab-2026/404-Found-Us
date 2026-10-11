import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useLocation, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    ScrollArea,
    Stack,
    Text,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconChevronLeft,
    IconFileText,
} from "@tabler/icons-react";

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
    const { pathname } = useLocation();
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

    const isStaffView =
        user?.role === "Advisor" || user?.role === "Coordinator";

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
                        err instanceof Error
                            ? err.message
                            : "Failed to load academic history.",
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

    // Opened from the Advising History list rather than a student's details page.
    const fromHistoryList = pathname.startsWith("/advising-history");

    function handleBack() {
        if (fromHistoryList) {
            navigate("/advising-history");
            return;
        }

        if (user?.role === "Advisor" && resolvedStudentId) {
            navigate(
                `/advising-students/${encodeURIComponent(resolvedStudentId)}`,
            );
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
            navigate(
                `/advising-students/${encodeURIComponent(resolvedStudentId)}/transcript`,
            );
            return;
        }

        navigate("/transcript");
    }

    function backLabel() {
        if (fromHistoryList) {
            return "Advising history";
        }

        if (user?.role === "Advisor") {
            return "Student details";
        }

        if (user?.role === "Coordinator") {
            return "Advising history";
        }

        return "My profile";
    }

    return (
        <Stack gap={24}>
            <Stack gap={8} align="flex-start">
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

                <Flex
                    justify="space-between"
                    align="flex-end"
                    gap="md"
                    wrap="wrap"
                    w="100%"
                >
                    <AppHeader
                        title="Academic History"
                        subtitle="Completed, current, and remaining curriculum courses"
                    />

                    {resolvedStudentId && (
                        <Button
                            variant="light"
                            color="brand"
                            radius="md"
                            leftSection={<IconFileText size={18} />}
                            onClick={handleViewTranscript}
                        >
                            View transcript
                        </Button>
                    )}
                </Flex>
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
                    <SummaryCard history={history} />

                    <CourseSection
                        title="Completed courses"
                        subtitle="Courses you have finished"
                        emptyMessage="No completed courses yet."
                        empty={history.completedCourses.length === 0}
                    >
                        {history.completedCourses.map((course) => (
                            <CourseRow
                                key={`${course.courseCode}-${course.termName ?? "term"}`}
                                primary={course.courseCode}
                                secondary={`${course.courseName} · ${course.creditHours} credit hrs${course.termName ? ` · ${course.termName}` : ""}`}
                                trailing={
                                    course.grade ? (
                                        <Badge
                                            variant="light"
                                            radius="xl"
                                            size="lg"
                                            color="blue"
                                        >
                                            {course.grade}
                                        </Badge>
                                    ) : undefined
                                }
                            />
                        ))}
                    </CourseSection>

                    <CourseSection
                        title="Current courses"
                        subtitle="Courses in progress this term"
                        emptyMessage="No current courses."
                        empty={history.currentCourses.length === 0}
                    >
                        {history.currentCourses.map((course) => (
                            <CourseRow
                                key={course.courseCode}
                                primary={course.courseCode}
                                secondary={`${course.courseName} · ${course.creditHours} credit hrs`}
                            />
                        ))}
                    </CourseSection>

                    <CourseSection
                        title="Remaining courses"
                        subtitle="Curriculum courses not yet completed or in progress"
                        emptyMessage="No remaining courses in the catalogue for this major."
                        empty={history.remainingCourses.length === 0}
                    >
                        {history.remainingCourses.map((course) => (
                            <CourseRow
                                key={course.courseCode}
                                primary={course.courseCode}
                                secondary={`${course.courseName} · ${course.creditHours} credit hrs · ${course.offeringSeason}`}
                                trailing={
                                    course.prerequisites.length > 0 ? (
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            ta="right"
                                            maw={220}
                                        >
                                            Prerequisites:{" "}
                                            {course.prerequisites.join(", ")}
                                        </Text>
                                    ) : (
                                        <Text fz={12} c="dimmed">
                                            No prerequisites
                                        </Text>
                                    )
                                }
                            />
                        ))}
                    </CourseSection>
                </>
            )}
        </Stack>
    );
}

function SummaryCard({
    history,
}: {
    history: AdvisingStudentAcademicHistory;
}) {
    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Stack gap={20}>
                <div>
                    <Text fw={600} fz={20}>
                        {history.fullName}
                    </Text>
                    <Text fz={13} c="dimmed" mt={4}>
                        {history.studentId} · {history.major}
                    </Text>
                </div>

                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns:
                            "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 20,
                        borderTop: "1px solid var(--mantine-color-gray-2)",
                        paddingTop: 20,
                    }}
                >
                    <SummaryField label="Assigned advisor">
                        {history.assignedAdvisor?.fullName ?? "Unassigned"}
                    </SummaryField>

                    <SummaryField label="Major">
                        {history.major}
                    </SummaryField>

                    <SummaryField label="GPA">
                        {formatGpa(history.gpa)}
                    </SummaryField>

                    <SummaryField label="Completed hours">
                        {formatOptionalNumber(history.completedHours)}
                    </SummaryField>

                    <SummaryField label="Current semester">
                        Sem {history.currentSemester}
                    </SummaryField>
                </Box>
            </Stack>
        </Paper>
    );
}

function SummaryField({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <div>
            <Text fz={12} c="dimmed" mb={6}>
                {label}
            </Text>
            <Text fz={14} fw={600}>
                {children}
            </Text>
        </div>
    );
}

function CourseSection({
    title,
    subtitle,
    emptyMessage,
    empty,
    children,
}: {
    title: string;
    subtitle: string;
    emptyMessage: string;
    empty: boolean;
    children: ReactNode;
}) {
    const hasItems = !empty;

    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Text fz={18} fw={600}>
                {title}
            </Text>
            <Text fz={13} c="dimmed" mt={4} mb={16}>
                {subtitle}
            </Text>

            {!hasItems ? (
                <Text fz={14} c="dimmed">
                    {emptyMessage}
                </Text>
            ) : (
                <ScrollArea.Autosize mah={420} type="auto">
                    <Stack gap={10} pr={4}>
                        {children}
                    </Stack>
                </ScrollArea.Autosize>
            )}
        </Paper>
    );
}

function CourseRow({
    primary,
    secondary,
    trailing,
}: {
    primary: string;
    secondary: string;
    trailing?: ReactNode;
}) {
    return (
        <Flex
            align="center"
            justify="space-between"
            gap={12}
            p="12px 14px"
            style={{
                border: "1px solid var(--mantine-color-gray-2)",
                borderRadius: 16,
            }}
        >
            <div>
                <Text fz={14} fw={600}>
                    {primary}
                </Text>
                <Text fz={13} c="dimmed" mt={2}>
                    {secondary}
                </Text>
            </div>

            {trailing}
        </Flex>
    );
}

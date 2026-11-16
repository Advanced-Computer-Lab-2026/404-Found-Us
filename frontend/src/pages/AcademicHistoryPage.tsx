import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useLocation, useNavigate, useParams } from "react-router";
import { Badge, Button, Group, ScrollArea, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconFileText } from "@tabler/icons-react";

import { useAuth } from "../context/AuthContext.tsx";
import {
    getAdvisingStudentAcademicHistory,
    type AdvisingStudentAcademicHistory,
} from "../api/advisors.ts";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
    StatStrip,
} from "../components/ui/index.tsx";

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
    const location = useLocation();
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
            navigate(`/advising-students/${encodeURIComponent(resolvedStudentId)}/transcript`, {
                state: { returnTo: `${location.pathname}${location.search}` },
            });
            return;
        }

        navigate("/transcript");
    }

    return (
        <PageStack>
            <Group justify="space-between" align="center" gap="md" wrap="wrap">
                {routeStudentId ? <PageBack onClick={handleBack} label="Back" /> : <span />}

                {resolvedStudentId && (
                    <Button
                        variant="light"
                        color="brand"
                        leftSection={<IconFileText size={18} />}
                        onClick={handleViewTranscript}
                    >
                        View transcript
                    </Button>
                )}
            </Group>

            {loading && <LoadingState />}

            {error && !loading && (
                <ErrorState message={`Unable to load academic history. ${error}`} />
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
                                        <Badge variant="light" size="lg" color="brand">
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
                                        <Text fz={12} c="dimmed" ta="right" maw={220}>
                                            Prerequisites: {course.prerequisites.join(", ")}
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
        </PageStack>
    );
}

function SummaryCard({ history }: { history: AdvisingStudentAcademicHistory }) {
    return (
        <>
            <StatStrip
                items={[
                    { label: "GPA", value: formatGpa(history.gpa), tone: "brand" },
                    {
                        label: "Completed hours",
                        value: formatOptionalNumber(history.completedHours),
                        tone: "brand",
                    },
                    {
                        label: "Current semester",
                        value: `Sem ${history.currentSemester}`,
                        tone: "gray",
                    },
                ]}
            />

            <Panel title={history.fullName} description={`${history.studentId} · ${history.major}`}>
                <Stack gap={20}>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
                        <Field label="Assigned advisor">
                            {history.assignedAdvisor?.fullName ?? "Unassigned"}
                        </Field>

                        <Field label="Major">{history.major}</Field>
                    </SimpleGrid>
                </Stack>
            </Panel>
        </>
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
        <Panel title={title} description={subtitle}>
            {!hasItems ? (
                <EmptyState title={emptyMessage} />
            ) : (
                <ScrollArea.Autosize mah={420} type="auto">
                    <Stack gap={8} pr={4}>
                        {children}
                    </Stack>
                </ScrollArea.Autosize>
            )}
        </Panel>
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
        <RecordRow>
            <Group justify="space-between" wrap="nowrap" gap={12}>
                <div>
                    <Text fz={14} fw={600}>
                        {primary}
                    </Text>
                    <Text fz={13} c="dimmed" mt={2}>
                        {secondary}
                    </Text>
                </div>

                {trailing}
            </Group>
        </RecordRow>
    );
}

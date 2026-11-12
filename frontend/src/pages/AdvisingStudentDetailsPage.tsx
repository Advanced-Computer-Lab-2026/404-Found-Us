
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { MandatoryCoursesCard } from "../components/MandatoryCoursesCard.tsx";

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
} from "@mantine/core";

import {
    IconAlertCircle,
    IconCalendarPlus,
    IconChevronLeft,
    IconCircleCheck,
    IconHistory,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";

import {
    getAdvisingStudent,
    type AdvisingStudentDetails,
} from "../api/advisors.ts";

export function AdvisingStudentDetailsPage() {
    const navigate = useNavigate();
    const { studentId } = useParams<{ studentId: string }>();

    const [student, setStudent] =
        useState<AdvisingStudentDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!studentId) {
            return;
        }

        const id = studentId;
        let cancelled = false;

        async function loadStudent() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudent(id);

                if (!cancelled) {
                    setStudent(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load student details.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadStudent();

        return () => {
            cancelled = true;
        };
    }, [studentId]);

    return (
        <Stack gap={24}>
            {/* Top navigation */}
            <Stack gap={8} align="flex-start">
                <Button
                    variant="subtle"
                    color="brand"
                    size="compact-md"
                    leftSection={<IconChevronLeft size={18} />}
                    onClick={() => navigate("/advising-students")}
                    styles={{ root: { paddingLeft: 0 } }}
                >
                    Advising Students
                </Button>

                {/* Academic History + Transcript */}
                {student && (
                    <Flex gap="sm" wrap="wrap">
                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconHistory size={18} />}
                            onClick={() =>
                                navigate(
                                    `/advising-students/${encodeURIComponent(
                                        student.studentId,
                                    )}/academic-history`,
                                )
                            }
                        >
                            Academic History
                        </Button>

                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconHistory size={18} />}
                            onClick={() =>
                                navigate(
                                    `/advising-students/${encodeURIComponent(
                                        student.studentId,
                                    )}/transcript`,
                                )
                            }
                        >
                            Transcript
                        </Button>
                    </Flex>
                )}

                <AppHeader
                    title="Student Details"
                    subtitle="Academic and advising information for this student"
                />
            </Stack>

            {/* Loading */}
            {loading && (
                <Flex justify="center" py={60}>
                    <Loader color="brand" />
                </Flex>
            )}

            {/* Error */}
            {error && !loading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load student"
                >
                    {error}
                </Alert>
            )}

            {/* Student details */}
            {!loading && !error && student && (
                <>
                    <ProfileCard
                        student={student}
                        onCreateSchedule={() =>
                            navigate(
                                `/advising-students/${encodeURIComponent(
                                    student.studentId,
                                )}/schedule`,
                            )
                        }
                        onViewAcademicHistory={() =>
                            navigate(
                                `/advising-students/${encodeURIComponent(
                                    student.studentId,
                                )}/academic-history`,
                            )
                        }
                    />

                    {/* Req 59: Bachelor Project Eligibility */}
                    <BachelorProjectEligibilityCard student={student} />

                    <Box
                        style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(12, 1fr)",
                            gap: 24,
                        }}
                    >
                        <Box
                            style={{
                                gridColumn: "9 / 13",
                            }}
                        >
                            <MandatoryCoursesCard
                                studentId={student.studentId}
                            />
                        </Box>
                    </Box>
                </>
            )}
        </Stack>
    );
}

/* -------------------------------------------------------------------------- */
/* Profile card                                                               */
/* -------------------------------------------------------------------------- */

function ProfileCard({
    student,
    onCreateSchedule,
}: {
    student: AdvisingStudentDetails;
    onCreateSchedule: () => void;
    onViewAcademicHistory: () => void;
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    const workflowStatus = student.workflowStatus ?? "Not Started";
    const scheduleStatus = student.scheduleStatus ?? "Not Started";

    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{
                borderColor: "var(--mantine-color-gray-1)",
            }}
        >
            <Stack gap={24}>
                <Flex align="center" gap={16} wrap="wrap">
                    <Flex
                        w={64}
                        h={64}
                        align="center"
                        justify="center"
                        style={{
                            borderRadius: "50%",
                            background: "var(--mantine-color-brand-0)",
                            flexShrink: 0,
                        }}
                    >
                        <Text fw={600} fz={22} c="brand">
                            {initials}
                        </Text>
                    </Flex>

                    <div>
                        <Text fw={600} fz={22}>
                            {student.fullName}
                        </Text>

                        <Text fz={13} c="dimmed" mt={2}>
                            {student.email}
                        </Text>
                    </div>

                    <Stack gap={8} align="flex-end" ml="auto">
                        <Button
                            color="brand"
                            radius="md"
                            size="md"
                            leftSection={<IconCalendarPlus size={18} />}
                            onClick={onCreateSchedule}
                        >
                            View schedule
                        </Button>

                        <Text fz={12} c="dimmed">
                            Last updated{" "}
                            {formatRelativeTime(student.lastUpdated)}
                        </Text>
                    </Stack>
                </Flex>

                <Box
                    pt={20}
                    style={{
                        display: "grid",
                        gridTemplateColumns:
                            "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 20,
                        borderTop:
                            "1px solid var(--mantine-color-gray-2)",
                    }}
                >
                    <Field label="Student ID">
                        <Text fz={14} fw={600}>
                            {student.studentId}
                        </Text>
                    </Field>

                    <Field label="Major · Semester">
                        <Text fz={14} fw={600}>
                            {student.major} · Sem {student.currentSemester}
                        </Text>
                    </Field>

                    <Field label="Academic standing">
                        <StatusPill
                            label={student.academicStanding}
                            color={
                                student.academicStanding === "Probation"
                                    ? "orange"
                                    : "green"
                            }
                        />
                    </Field>

                    <Field label="Assigned advisor">
                        <Text fz={14} fw={600}>
                            {student.assignedAdvisor?.fullName ??
                                "Unassigned"}
                        </Text>
                    </Field>

                    {/* Req 59: Credit-hour allowance */}
                    <Field label="Credit-hour allowance">
                        {student.creditAllowance ? (
                            <Stack gap={4}>
                                <Text fz={20} fw={700} c="brand">
                                    {student.creditAllowance.allowedHours} hours
                                </Text>

                                <Text fz={12} c="dimmed">
                                    Standard allowance:{" "}
                                    {student.creditAllowance.standardHours} hours
                                </Text>

                                {student.creditAllowance.isOnProbation && (
                                    <StatusPill
                                        label="25% probation reduction"
                                        color="orange"
                                    />
                                )}
                            </Stack>
                        ) : (
                            <Text fz={13} c="red">
                                {student.creditAllowanceError ??
                                    "Allowance unavailable"}
                            </Text>
                        )}
                    </Field>

                    {/* Req 59: Automatically calculated schedule status */}
                    <Field label="Schedule status">
                        <StatusPill
                            label={scheduleStatus}
                            color={getScheduleColor(scheduleStatus)}
                        />
                        <Text fz={11} c="dimmed" mt={4}>
                            Calculated from the student's schedule
                        </Text>
                    </Field>

                    <Field label="Workflow status">
                        <StatusPill
                            label={workflowStatus}
                            color={getWorkflowColor(workflowStatus)}
                        />

                        <Text
                            fz={12}
                            mt={4}
                            c={student.blockingStep ? "red.7" : "dimmed"}
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                            }}
                            lineClamp={2}
                        >
                            {student.blockingStep ? (
                                <>
                                    <IconAlertCircle
                                        size={13}
                                        style={{ flexShrink: 0 }}
                                    />
                                    Blocked · {student.blockingStep}
                                </>
                            ) : (
                                <>
                                    <IconCircleCheck
                                        size={13}
                                        style={{ flexShrink: 0 }}
                                    />
                                    No blocking issues
                                </>
                            )}
                        </Text>
                    </Field>

                    <Field label="Advising reason">
                        {(student.advisingReasons ?? []).length === 0 ? (
                            <Text fz={14} c="dimmed">
                                None recorded
                            </Text>
                        ) : (
                            <Flex gap={6} wrap="wrap">
                                {student.advisingReasons.map((reason) => (
                                    <StatusPill
                                        key={reason}
                                        label={reason}
                                        color="gray"
                                    />
                                ))}
                            </Flex>
                        )}
                    </Field>

                    <Field label="Pending requests">
                        {(student.pendingRequestTypes ?? []).length === 0 ? (
                            <Text fz={14} c="dimmed">
                                No pending requests
                            </Text>
                        ) : (
                            <Flex gap={6} wrap="wrap">
                                {student.pendingRequestTypes.map((request) => (
                                    <StatusPill
                                        key={request}
                                        label={request}
                                        color="yellow"
                                    />
                                ))}
                            </Flex>
                        )}
                    </Field>
                </Box>
            </Stack>
        </Paper>
    );
}

/* -------------------------------------------------------------------------- */
/* Req 59: Bachelor Project Eligibility                                       */
/* -------------------------------------------------------------------------- */

function BachelorProjectEligibilityCard({
    student,
}: {
    student: AdvisingStudentDetails;
}) {
    const eligibility = student.bachelorProjectEligibility;

    if (!eligibility) {
        return (
            <Alert
                color="yellow"
                title="Bachelor Project Eligibility"
                icon={<IconAlertCircle size={18} />}
            >
                Eligibility information is currently unavailable.
            </Alert>
        );
    }

    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{
                borderColor: "var(--mantine-color-gray-1)",
            }}
        >
            <Stack gap="lg">
                <Flex justify="space-between" align="center" wrap="wrap">
                    <div>
                        <Text fw={700} fz={18}>
                            Bachelor Project Eligibility
                        </Text>
                        <Text c="dimmed" fz={13} mt={4}>
                            Automatically calculated from the student's academic records
                        </Text>
                    </div>

                    <Badge
                        size="xl"
                        radius="xl"
                        color={eligibility.eligible ? "green" : "red"}
                        variant="light"
                    >
                        {eligibility.eligible
                            ? "Eligible"
                            : "Not Eligible"}
                    </Badge>
                </Flex>

                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns:
                            "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 16,
                    }}
                >
                    <EligibilityCheck
                        label="Semester 1–6 required courses"
                        completed={eligibility.completedRequiredCourses}
                    />

                    <EligibilityCheck
                        label="All English courses, including RPW"
                        completed={eligibility.englishCoursesCompleted}
                    />
                </Box>

                <DividerLine />

                <Stack gap={8}>
                    <Text fw={600} fz={14}>
                        Failed courses
                    </Text>

                    <Text fz={13} c="dimmed">
                        Unresolved failed courses from semesters 1–6:{" "}
                        <Text span fw={700} c="dark">
                            {eligibility.unresolvedFailedCourses}
                        </Text>
                    </Text>

                    {eligibility.unresolvedFailedCourses > 0 &&
                        eligibility.unresolvedFailedCourses <= 2 && (
                            <Alert
                                color="blue"
                                icon={<IconCircleCheck size={18} />}
                                title="Failed-course exception"
                            >
                                The student has one or two failed courses from
                                semesters 1–6. This does not prevent eligibility
                                if all English courses, including RPW, are completed.
                            </Alert>
                        )}
                </Stack>

                {eligibility.missingCourses.length > 0 && (
                    <Stack gap={8}>
                        <Text fw={600} fz={14}>
                            Missing required courses
                        </Text>

                        <Flex gap={8} wrap="wrap">
                            {eligibility.missingCourses.map((course) => (
                                <StatusPill
                                    key={course}
                                    label={course}
                                    color="red"
                                />
                            ))}
                        </Flex>
                    </Stack>
                )}

                {eligibility.missingEnglishCourses.length > 0 && (
                    <Stack gap={8}>
                        <Text fw={600} fz={14}>
                            Missing English courses
                        </Text>

                        <Flex gap={8} wrap="wrap">
                            {eligibility.missingEnglishCourses.map((course) => (
                                <StatusPill
                                    key={course}
                                    label={course}
                                    color="red"
                                />
                            ))}
                        </Flex>
                    </Stack>
                )}

                <Alert
                    color={eligibility.eligible ? "green" : "orange"}
                    icon={
                        eligibility.eligible
                            ? <IconCircleCheck size={18} />
                            : <IconAlertCircle size={18} />
                    }
                    title="Eligibility explanation"
                >
                    {eligibility.reason}
                </Alert>
            </Stack>
        </Paper>
    );
}

function EligibilityCheck({
    label,
    completed,
}: {
    label: string;
    completed: boolean;
}) {
    return (
        <Flex
            align="center"
            gap={10}
            p="sm"
            style={{
                border: "1px solid var(--mantine-color-gray-2)",
                borderRadius: 12,
            }}
        >
            {completed ? (
                <IconCircleCheck
                    color="var(--mantine-color-green-6)"
                    size={22}
                />
            ) : (
                <IconAlertCircle
                    color="var(--mantine-color-red-6)"
                    size={22}
                />
            )}

            <div>
                <Text fw={600} fz={13}>
                    {label}
                </Text>
                <Text
                    fz={12}
                    c={completed ? "green.7" : "red.7"}
                >
                    {completed ? "Completed" : "Not completed"}
                </Text>
            </div>
        </Flex>
    );
}

function DividerLine() {
    return (
        <Box
            style={{
                height: 1,
                background: "var(--mantine-color-gray-2)",
            }}
        />
    );
}

function Field({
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

            {children}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function StatusPill({
    label,
    color,
}: {
    label: string;
    color: string;
}) {
    return (
        <Badge
            variant="light"
            radius="xl"
            size="lg"
            color={color}
            tt="none"
            fw={500}
            style={{ maxWidth: "100%" }}
            styles={{
                label: {
                    overflow: "visible",
                    textOverflow: "clip",
                },
            }}
        >
            {label}
        </Badge>
    );
}

function getScheduleColor(status: string): string {
    switch (status) {
        case "Not Started":
            return "gray";

        case "Draft":
            return "blue";

        case "Ready for Student Review":
            return "orange";

        case "Processed":
            return "green";

        default:
            return "blue";
    }
}

function getWorkflowColor(status: string): string {
    switch (status) {
        case "Not Started":
            return "gray";

        case "Draft":
        case "Ready for Student Review":
            return "blue";

        case "Change Request Pending":
        case "Pending Approval":
            return "orange";

        case "Awaiting Payment Choice":
            return "yellow";

        case "Deferred to Next Installment":
            return "grape";

        case "Ready to Process":
            return "teal";

        case "Processed":
            return "green";

        case "Reopened":
            return "red";

        default:
            return "blue";
    }
}

function formatRelativeTime(dateString: string): string {
    if (!dateString) {
        return "—";
    }

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    const diffMs = Date.now() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);

    if (diffMinutes < 1) {
        return "just now";
    }

    if (diffMinutes < 60) {
        return `${diffMinutes}m ago`;
    }

    const diffHours = Math.floor(diffMinutes / 60);

    if (diffHours < 24) {
        return `${diffHours}h ago`;
    }

    const diffDays = Math.floor(diffHours / 24);

    if (diffDays === 1) {
        return "1 day ago";
    }

    if (diffDays < 7) {
        return `${diffDays} days ago`;
    }

    if (diffDays < 30) {
        const weeks = Math.floor(diffDays / 7);

        return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
    }

    return date.toLocaleDateString();
}

import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { MandatoryCoursesCard } from "../components/MandatoryCoursesCard.tsx";

import { Avatar, Badge, Box, Button, Flex, Group, Stack, Text } from "@mantine/core";

import {
    IconCalendarPlus,
    IconCircleCheck,
    IconAlertCircle,
    IconHistory,
} from "@tabler/icons-react";

import {
    ErrorState,
    Field,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
} from "../components/ui/index.tsx";

import { getAdvisingStudent, type AdvisingStudentDetails } from "../api/advisors.ts";
import { statusColor } from "../components/ui/status.ts";

export function AdvisingStudentDetailsPage() {
    const navigate = useNavigate();
    const { studentId } = useParams<{ studentId: string }>();

    const [student, setStudent] = useState<AdvisingStudentDetails | null>(null);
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
                        err instanceof Error ? err.message : "Failed to load student details.",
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
        <PageStack>
            {/* Top navigation */}
            <Group justify="space-between" align="center" gap="sm" wrap="wrap">
                <PageBack to="/advising-students" label="Back" />

                {/* Academic History + Transcript */}
                {student && (
                    <Group gap="sm">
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
                    </Group>
                )}
            </Group>

            {/* Loading */}
            {loading && <LoadingState label="Loading student…" />}

            {/* Error */}
            {error && !loading && <ErrorState message={<>Unable to load student. {error}</>} />}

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
                    />

                    <Box>
                        <MandatoryCoursesCard
                            studentId={student.studentId}
                            layout="card"
                            addingCourseId={null}
                            selectionDisabled={true}
                            onAdd={() => {}}
                        />
                    </Box>

                    {/*
                     * Later requirements add their cards here:
                     * transcript (55, 56).
                     */}
                </>
            )}
        </PageStack>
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
}) {
    const initials = student.fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    const workflowStatus = student.workflowStatus ?? "Not Started";

    return (
        <Panel>
            <Stack gap={24}>
                <Flex align="center" gap={16} wrap="wrap">
                    <Avatar size={64} color="brand" variant="light" radius="50%" fz={22} fw={600}>
                        {initials}
                    </Avatar>

                    <Box miw={0}>
                        <Text fw={600} fz={22}>
                            {student.fullName}
                        </Text>

                        <Text fz={13} c="dimmed" mt={2}>
                            {student.email}
                        </Text>
                    </Box>

                    <Stack gap={8} align="flex-end" ml="auto">
                        <Button
                            color="brand"
                            leftSection={<IconCalendarPlus size={18} />}
                            onClick={onCreateSchedule}
                        >
                            View schedule
                        </Button>

                        <Text fz={12} c="dimmed">
                            Last updated {formatRelativeTime(student.lastUpdated)}
                        </Text>
                    </Stack>
                </Flex>

                <Box
                    pt={20}
                    style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 20,
                        borderTop: "1px solid var(--ui-line)",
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
                            color={student.academicStanding === "Probation" ? "orange" : "green"}
                        />
                    </Field>

                    <Field label="Assigned advisor">
                        <Text fz={14} fw={600}>
                            {student.assignedAdvisor?.fullName ?? "Unassigned"}
                        </Text>
                    </Field>

                    <Field label="Workflow status">
                        <StatusPill label={workflowStatus} color={statusColor(workflowStatus)} />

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
                                    <IconAlertCircle size={13} style={{ flexShrink: 0 }} />
                                    Blocked · {student.blockingStep}
                                </>
                            ) : (
                                <>
                                    <IconCircleCheck size={13} style={{ flexShrink: 0 }} />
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
                                    <StatusPill key={reason} label={reason} color="gray" />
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
                                    <StatusPill key={request} label={request} color="orange" />
                                ))}
                            </Flex>
                        )}
                    </Field>
                </Box>
            </Stack>
        </Panel>
    );
}

/* -------------------------------------------------------------------------- */
/* Helpers (same rules as the list page)                                      */
/* -------------------------------------------------------------------------- */

function StatusPill({ label, color }: { label: string; color: string }) {
    return (
        <Badge
            variant="light"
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

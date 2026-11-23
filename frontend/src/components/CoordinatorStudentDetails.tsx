import {
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Paper,
    SimpleGrid,
    Stack,
    Tabs,
    Text,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconCalendar,
    IconFileText,
    IconHistory,
    IconSchool,
    IconUser,
} from "@tabler/icons-react";
import { useNavigate } from "react-router";
import type { StudentDetails } from "../api/students.ts";
import { AdvisingScheduleAction } from "./AdvisingScheduleAction.tsx";
import { AdvisorHistoryCard } from "./AdvisorHistoryCard.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";
import { BachelorTopicAssignment } from "./BachelorTopicAssignment.tsx";
import { NormalBachelorAssignment } from "./NormalBachelorAssignment.tsx";
import { formatDateTime } from "../utils/format.ts";

function Detail({ label, value }: { label: string; value: string | number | null | undefined }) {
    return (
        <Box>
            <Text fz={12} c="dimmed" mb={5}>
                {label}
            </Text>
            <Text fz={14} fw={600}>
                {value ?? "—"}
            </Text>
        </Box>
    );
}

export function CoordinatorStudentDetails({ student }: { student: StudentDetails }) {
    const navigate = useNavigate();
    const advising = student.studentType === "Advising";
    const studentPath = `/advising-students/${encodeURIComponent(student.studentId)}`;
    const pending = student.pendingRequestTypes ?? [];
    const eligibility = student.bachelorProjectEligibility;
    const allowance = student.creditAllowance;
    return (
        <Stack gap={20} className="student-workspace">
            <Button
                variant="subtle"
                color="gray"
                w="fit-content"
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate("/students")}
            >
                Student directory
            </Button>
            <Paper withBorder p="lg" className="student-identity-panel">
                <Group justify="space-between" align="flex-start" gap={20}>
                    <Group wrap="nowrap" gap={16}>
                        <Avatar size={64} radius="xl" color="brand">
                            {student.fullName
                                .trim()
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0])
                                .join("")}
                        </Avatar>
                        <Box miw={0}>
                            <Text fz={23} fw={700} lh={1.25}>
                                {student.fullName}
                            </Text>
                            <Text fz={13} c="dimmed" mt={5}>
                                {student.email}
                            </Text>
                            <Group gap={7} mt={10}>
                                <Badge variant="light">{student.studentId}</Badge>
                                <Badge variant="light" color="gray">
                                    {student.studentType} student
                                </Badge>
                                <Badge variant="light" color={student.isActive ? "green" : "red"}>
                                    {student.isActive ? "Active account" : "Inactive account"}
                                </Badge>
                            </Group>
                        </Box>
                    </Group>
                    <Group gap={8} className="student-primary-actions">
                        {/* Req 123: this student's processing and reopening history */}
                        {advising && (
                            <Button
                                variant="light"
                                leftSection={<IconHistory size={16} />}
                                onClick={() =>
                                    navigate(
                                        `/schedule-history/${encodeURIComponent(student.studentId)}`,
                                    )
                                }
                            >
                                Schedule history
                            </Button>
                        )}
                        {advising ? (
                            <AdvisingScheduleAction studentId={student.studentId} />
                        ) : (
                            <Button
                                leftSection={<IconCalendar size={16} />}
                                onClick={() =>
                                    navigate(
                                        `/schedule?student=${encodeURIComponent(student.studentId)}`,
                                    )
                                }
                            >
                                View schedule
                            </Button>
                        )}
                    </Group>
                </Group>
            </Paper>
            <SimpleGrid cols={{ base: 2, lg: 4 }} spacing={16}>
                {[
                    {
                        label: "Major / semester",
                        value: `${student.major} · Semester ${student.currentSemester}`,
                    },
                    { label: "Academic standing", value: student.academicStanding },
                    {
                        label: "Allowed credit hours",
                        value: allowance
                            ? `${allowance.effectiveAllowedHours} hours`
                            : "Unavailable",
                    },
                    { label: "Pending requests", value: pending.length },
                ].map((item) => (
                    <Paper withBorder p="lg" key={item.label}>
                        <Detail label={item.label} value={item.value} />
                    </Paper>
                ))}
            </SimpleGrid>
            <Tabs defaultValue="overview">
                <Tabs.List mb={20}>
                    <Tabs.Tab value="overview" leftSection={<IconUser size={16} />}>
                        Overview
                    </Tabs.Tab>
                    <Tabs.Tab value="academic" leftSection={<IconHistory size={16} />}>
                        Academic records
                    </Tabs.Tab>
                    <Tabs.Tab value="bachelor" leftSection={<IconSchool size={16} />}>
                        Bachelor project
                    </Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="overview">
                    <div className="student-details-grid">
                        <Stack gap={20}>
                            <Paper withBorder p="lg">
                                <Text fw={700} fz={16} mb={18}>
                                    Scheduling & workflow
                                </Text>
                                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={20}>
                                    <Box>
                                        <Text fz={12} c="dimmed" mb={6}>
                                            Workflow status
                                        </Text>
                                        <Badge variant="light">{student.workflowStatus}</Badge>
                                    </Box>
                                    <Detail
                                        label="Schedule status"
                                        value={student.scheduleStatus ?? "Not started"}
                                    />
                                    <Detail
                                        label="Standard credit allowance"
                                        value={
                                            allowance
                                                ? `${allowance.standardHours} hours`
                                                : "Unavailable"
                                        }
                                    />
                                    <Detail
                                        label="Approved extra hours"
                                        value={allowance?.approvedExtraHours ?? 0}
                                    />
                                </SimpleGrid>
                                {student.creditAllowanceError && (
                                    <Alert color="red" mt={18}>
                                        {student.creditAllowanceError}
                                    </Alert>
                                )}
                                {allowance?.isOnProbation && (
                                    <Alert color="orange" mt={18}>
                                        Probation reduces the standard allowance by 25%, rounded up.
                                        Extra hours are not permitted.
                                    </Alert>
                                )}
                                <Divider my={20} />
                                <Text fz={12} c="dimmed" mb={6}>
                                    Next step
                                </Text>
                                <Alert color={student.blockingStep ? "orange" : "green"}>
                                    {student.blockingStep ?? "No blocking step recorded."}
                                </Alert>
                                <Text fz={12} c="dimmed" mt={16}>
                                    Last updated{" "}
                                    {student.lastUpdated
                                        ? formatDateTime(student.lastUpdated)
                                        : "—"}
                                </Text>
                            </Paper>
                            <Paper withBorder p="lg">
                                <Group justify="space-between" mb={16}>
                                    <Text fw={700} fz={16}>
                                        Pending requests
                                    </Text>
                                    <Badge
                                        variant="light"
                                        color={pending.length ? "orange" : "gray"}
                                    >
                                        {pending.length}
                                    </Badge>
                                </Group>
                                {pending.length ? (
                                    <Group gap={8}>
                                        {pending.map((request) => (
                                            <Badge key={request} variant="light" color="orange">
                                                {request}
                                            </Badge>
                                        ))}
                                    </Group>
                                ) : (
                                    <Text fz={13} c="dimmed">
                                        No pending requests for this student.
                                    </Text>
                                )}
                                {student.advisingReasons?.length > 0 && (
                                    <>
                                        <Divider my={18} />
                                        <Text fz={12} c="dimmed" mb={8}>
                                            Advising reasons
                                        </Text>
                                        <Stack gap={6}>
                                            {student.advisingReasons.map((reason) => (
                                                <Text fz={13} key={reason}>
                                                    {reason}
                                                </Text>
                                            ))}
                                        </Stack>
                                    </>
                                )}
                            </Paper>
                        </Stack>
                        <Stack gap={20}>
                            <Paper withBorder p="lg">
                                <Group justify="space-between" mb={18}>
                                    <Text fw={700} fz={16}>
                                        Assigned advisor
                                    </Text>
                                    {advising && (
                                        <Button
                                            size="compact-xs"
                                            variant="subtle"
                                            onClick={() => navigate("/advisor-assignments")}
                                        >
                                            Manage
                                        </Button>
                                    )}
                                </Group>
                                {student.assignedAdvisor ? (
                                    <>
                                        <Text fw={600} fz={14}>
                                            {student.assignedAdvisor.fullName}
                                        </Text>
                                        <Text fz={12} c="dimmed" mt={5}>
                                            {student.assignedAdvisor.email}
                                        </Text>
                                    </>
                                ) : (
                                    <Text fz={13} c="dimmed">
                                        {advising
                                            ? "No advisor assigned yet."
                                            : "Advisor assignment is not required for normal students."}
                                    </Text>
                                )}
                            </Paper>
                            {advising && (
                                <Paper withBorder p="lg">
                                    <Text fw={700} fz={16} mb={18}>
                                        Extra hours
                                    </Text>
                                    <Stack gap={18}>
                                        <Detail
                                            label="Approval"
                                            value={student.extraHours.approval}
                                        />
                                        <Detail
                                            label="Settlement"
                                            value={student.extraHours.settlement}
                                        />
                                    </Stack>
                                </Paper>
                            )}
                            <ExtraHoursHistory studentId={student.studentId} />
                            <AdvisorHistoryCard student={student} />
                        </Stack>
                    </div>
                </Tabs.Panel>
                <Tabs.Panel value="academic">
                    <Paper withBorder p="lg">
                        <Text fw={700} fz={16} mb={6}>
                            Academic records
                        </Text>
                        <Text fz={13} c="dimmed" mb={20}>
                            Review the student's academic progress and official records.
                        </Text>
                        {advising ? (
                            <Group>
                                <Button
                                    variant="light"
                                    leftSection={<IconHistory size={16} />}
                                    onClick={() => navigate(`${studentPath}/academic-history`)}
                                >
                                    Academic history
                                </Button>
                                <Button
                                    variant="light"
                                    leftSection={<IconFileText size={16} />}
                                    onClick={() => navigate(`${studentPath}/transcript`)}
                                >
                                    Transcript
                                </Button>
                            </Group>
                        ) : (
                            <Text fz={13} c="dimmed">
                                Advising history and transcripts are available for advising
                                students.
                            </Text>
                        )}
                    </Paper>
                </Tabs.Panel>
                <Tabs.Panel value="bachelor">
                    <Stack gap={20}>
                        {eligibility && (
                            <Paper withBorder p="lg">
                                <Group justify="space-between" mb={16}>
                                    <Text fw={700} fz={16}>
                                        Bachelor-project eligibility
                                    </Text>
                                    <Badge
                                        variant="light"
                                        color={eligibility.eligible ? "green" : "orange"}
                                    >
                                        {eligibility.eligible ? "Eligible" : "Not eligible"}
                                    </Badge>
                                </Group>
                                <Text fz={14}>{eligibility.reason}</Text>
                                {eligibility.missingEnglishCourses.length > 0 && (
                                    <Text fz={13} c="dimmed" mt={12}>
                                        Incomplete English / RPW:{" "}
                                        {eligibility.missingEnglishCourses.join(", ")}
                                    </Text>
                                )}
                                {eligibility.missingCourses.length > 0 && (
                                    <Text fz={13} c="dimmed" mt={12}>
                                        Incomplete semester 1–6 courses:{" "}
                                        {eligibility.missingCourses.join(", ")}
                                    </Text>
                                )}
                                <Text fz={13} c="dimmed" mt={12}>
                                    Unresolved failed courses: {eligibility.unresolvedFailedCourses}
                                </Text>
                            </Paper>
                        )}
                        {!advising && <NormalBachelorAssignment studentId={student.studentId} />}
                        <BachelorTopicAssignment studentId={student.studentId} showEmpty />
                    </Stack>
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

import type { ReactNode } from "react";
import {
    Avatar,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Paper,
    Stack,
    Tabs,
    Text,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconCalendar,
    IconClockHour4,
    IconFileText,
    IconHistory,
    IconSchool,
    IconUser,
    IconUsers,
} from "@tabler/icons-react";
import { useNavigate } from "react-router";
import type { StudentDetails } from "../api/students.ts";
import { getExtraHoursHistory } from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime, initials } from "../utils/format.ts";
import { AdvisingScheduleAction } from "./AdvisingScheduleAction.tsx";
import { AdvisorHistory } from "./AdvisorHistory.tsx";
import { BachelorTopicAssignment } from "./BachelorTopicAssignment.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";
import { NormalBachelorAssignment } from "./NormalBachelorAssignment.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import "./studentDetails.css";

/** Bachelor projects are not shown for students before this semester. */
const BACHELOR_SEMESTER = 8;

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div>
            <Text component="dt" fz="xs" c="dimmed" mb={2}>
                {label}
            </Text>
            <Text component="dd" fz="sm" fw={600}>
                {children}
            </Text>
        </div>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <Text component="dt" fz="sm" c="dimmed">
                {label}
            </Text>
            <Text component="dd" fz="sm" fw={600}>
                {children}
            </Text>
        </>
    );
}

function Section({
    title,
    action,
    children,
}: {
    title: string;
    action?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Box component="section" aria-label={title}>
            <Group justify="space-between" mb="var(--student-row-gap)">
                <Text component="h2" fw={600} fz="md" m={0}>
                    {title}
                </Text>
                {action}
            </Group>
            {children}
        </Box>
    );
}

/**
 * Req 9: a student's details, for the Coordinator, an Administrator or an
 * Advisor, kept to one screen. The histories and the bachelor project have
 * tabs of their own, shown only for a student who has something in them.
 */
export function StudentDetailsView({
    student,
    onToggleStatus,
    updatingStatus,
}: {
    student: StudentDetails;
    /** Activates or deactivates the account. Only an Administrator may. */
    onToggleStatus: () => void;
    updatingStatus: boolean;
}) {
    const navigate = useNavigate();
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const administrator = user?.role === "Administrator";
    const advisor = user?.role === "Advisor";

    const advising = student.studentType === "Advising";
    const id = encodeURIComponent(student.studentId);
    const pending = student.pendingRequestTypes ?? [];
    const reasons = student.advisingReasons ?? [];
    const allowance = student.creditAllowance;
    const eligibility = student.bachelorProjectEligibility;
    const eligibilityBadge = eligibility && (
        <StatusBadge status={eligibility.eligible ? "Eligible" : "Not eligible"} />
    );

    // Req 95: the Coordinator and Advisors see the extra-hours requests.
    const extraHours = useLoad(() => getExtraHoursHistory({ studentId: student.studentId }), id, {
        enabled: coordinator || advisor,
    });
    const showExtraHours =
        Boolean(extraHours.error) || Boolean(extraHours.data && extraHours.data.requests.length > 0);
    const showAdvisors = advising && (student.advisorHistory ?? []).length > 0;
    const showBachelor =
        student.currentSemester >= BACHELOR_SEMESTER && (coordinator || Boolean(eligibility));
    const hasTabs = showExtraHours || showAdvisors || showBachelor;
    const showRequests =
        pending.length > 0 || reasons.length > 0 || Boolean(showBachelor && eligibility);

    const links = [
        {
            label: "Academic history",
            icon: IconHistory,
            to: `/advising-students/${id}/academic-history`,
            shown: advising,
        },
        {
            label: "Transcript",
            icon: IconFileText,
            to: `/advising-students/${id}/transcript`,
            shown: advising,
        },
        // Req 103: the student's own advisor plans it, in the 8th semester
        {
            label: "Graduation plan",
            icon: IconSchool,
            to: `/advising-students/${id}/graduation-plan`,
            shown:
                advising &&
                advisor &&
                student.assignedAdvisor?.id === user?.id &&
                student.currentSemester === 8,
        },
        // Req 123: this student's processing and reopening history
        {
            label: "Schedule history",
            icon: IconCalendar,
            to: `/schedule-history/${id}`,
            shown: advising && (coordinator || administrator),
        },
    ].filter((link) => link.shown);

    return (
        <Stack gap="var(--student-gap)" className="student-workspace">
            <Paper px="lg" py="var(--student-header-pad)" className="student-identity-panel student-header">
                <Group wrap="nowrap" gap={14} miw={0} className="student-header-name">
                    <Avatar size={48} radius="xl" color="brand" aria-hidden>
                        {initials(student.fullName)}
                    </Avatar>
                    <Box miw={0}>
                        <Group gap={8}>
                            <Text fz="lg" fw={700} lh={1.25}>
                                {student.fullName}
                            </Text>
                            <StatusBadge
                                size="sm"
                                status={student.isActive ? "Active" : "Inactive"}
                            />
                        </Group>
                        <Text fz="xs" c="dimmed" mt={2}>
                            {student.studentId} · {student.studentType} student · {student.email}
                        </Text>
                    </Box>
                </Group>
                <dl className="student-facts">
                    <Fact label="Major / semester">
                        {student.major} · Semester {student.currentSemester}
                    </Fact>
                    <Fact label="Academic standing">{student.academicStanding || "—"}</Fact>
                    {(advising || allowance) && (
                        <Fact label="Allowed hours">
                            {allowance ? `${allowance.effectiveAllowedHours} hours` : "Unavailable"}
                        </Fact>
                    )}
                    <Fact label="Pending requests">{pending.length}</Fact>
                </dl>
                {advising && (coordinator || advisor) && (
                    <AdvisingScheduleAction studentId={student.studentId} />
                )}
                {!advising && coordinator && (
                    <Button
                        leftSection={<IconCalendar size={16} />}
                        onClick={() => navigate(`/schedule?student=${id}`)}
                    >
                        View schedule
                    </Button>
                )}
                {administrator && (
                    <Button
                        variant="light"
                        color={student.isActive ? "red" : "green"}
                        onClick={onToggleStatus}
                        loading={updatingStatus}
                    >
                        {student.isActive ? "Deactivate account" : "Activate account"}
                    </Button>
                )}
            </Paper>

            <Tabs defaultValue="overview">
                {hasTabs && (
                    <Tabs.List mb="var(--student-gap)">
                        <Tabs.Tab value="overview" leftSection={<IconUser size={16} />}>
                            Overview
                        </Tabs.Tab>
                        {showExtraHours && (
                            <Tabs.Tab
                                value="extra-hours"
                                leftSection={<IconClockHour4 size={16} />}
                            >
                                Extra-hours history
                            </Tabs.Tab>
                        )}
                        {showAdvisors && (
                            <Tabs.Tab value="advisors" leftSection={<IconUsers size={16} />}>
                                Advisor history
                            </Tabs.Tab>
                        )}
                        {showBachelor && (
                            <Tabs.Tab value="bachelor" leftSection={<IconSchool size={16} />}>
                                Bachelor project
                            </Tabs.Tab>
                        )}
                    </Tabs.List>
                )}

                <Tabs.Panel value="overview">
                    <Paper px="lg" py="var(--student-pad)">
                        <div className="student-sections">
                            <Section title="Schedule">
                                <dl className="student-rows">
                                    <Row label="Workflow status">
                                        <StatusBadge
                                            status={student.workflowStatus || "Not Started"}
                                        />
                                    </Row>
                                    {(advising || student.scheduleStatus) && (
                                        <Row label="Schedule status">
                                            {student.scheduleStatus ?? "Not Started"}
                                        </Row>
                                    )}
                                    <Row label="Blocking step">
                                        {student.blockingStep ? (
                                            <Text span inherit c="red.8">
                                                <IconAlertCircle
                                                    size={16}
                                                    style={{ verticalAlign: -3, marginRight: 6 }}
                                                    aria-hidden
                                                />
                                                {student.blockingStep}
                                            </Text>
                                        ) : (
                                            "None"
                                        )}
                                    </Row>
                                    <Row label="Last updated">
                                        {formatDateTime(student.lastUpdated)}
                                    </Row>
                                </dl>
                            </Section>

                            {(advising || allowance || student.creditAllowanceError) && (
                                <Section title="Credit hours">
                                    <dl className="student-rows">
                                        <Row label="Standard allowance">
                                            {allowance
                                                ? `${allowance.standardHours} hours`
                                                : "Unavailable"}
                                        </Row>
                                        <Row label="Approved extra hours">
                                            {allowance?.approvedExtraHours
                                                ? `${allowance.approvedExtraHours} hours, settled`
                                                : "None"}
                                        </Row>
                                        {advising && (
                                            <>
                                                <Row label="Extra-hours approval">
                                                    <StatusBadge
                                                        status={student.extraHours.approval}
                                                    />
                                                </Row>
                                                <Row label="Extra-hours settlement">
                                                    <StatusBadge
                                                        status={student.extraHours.settlement}
                                                    />
                                                </Row>
                                            </>
                                        )}
                                    </dl>
                                    {student.creditAllowanceError && (
                                        <Text fz="xs" c="red.8" mt={8} role="alert">
                                            {student.creditAllowanceError}
                                        </Text>
                                    )}
                                    {allowance?.isOnProbation && (
                                        <Text fz="xs" c="orange.9" mt={8}>
                                            Probation reduces the standard allowance by 25%, rounded
                                            up. Extra hours are not permitted.
                                        </Text>
                                    )}
                                </Section>
                            )}

                            {showRequests && (
                                <Section title={advising ? "Requests & advising" : "Requests"}>
                                    <dl className="student-rows">
                                        {pending.length > 0 && (
                                            <Row label="Pending requests">
                                                <Group component="span" gap={6}>
                                                    {pending.map((request) => (
                                                        <Badge
                                                            key={request}
                                                            variant="light"
                                                            color="orange"
                                                        >
                                                            {request}
                                                        </Badge>
                                                    ))}
                                                </Group>
                                            </Row>
                                        )}
                                        {reasons.length > 0 && (
                                            <Row label="Advising reasons">
                                                <Stack component="span" gap={4}>
                                                    {reasons.map((reason) => (
                                                        <span key={reason}>{reason}</span>
                                                    ))}
                                                </Stack>
                                            </Row>
                                        )}
                                        {showBachelor && eligibility && (
                                            <Row label="Bachelor project">{eligibilityBadge}</Row>
                                        )}
                                    </dl>
                                </Section>
                            )}
                        </div>

                        {/* Normal students have no advisor and no advising records. */}
                        {advising && (
                            <>
                                <Divider color="gray.2" my="var(--student-divider)" />
                                <Group justify="space-between" gap={16}>
                                    <Group gap={12}>
                                        <Text component="h2" fw={600} fz="sm" m={0}>
                                            Assigned advisor
                                        </Text>
                                        {student.assignedAdvisor ? (
                                            <Text fz="sm">
                                                {student.assignedAdvisor.fullName}{" "}
                                                <Text span c="dimmed" fz="xs">
                                                    · {student.assignedAdvisor.email}
                                                </Text>
                                            </Text>
                                        ) : (
                                            <Text fz="sm" c="dimmed">
                                                No advisor assigned yet.
                                            </Text>
                                        )}
                                        {coordinator && (
                                            <Button
                                                size="compact-xs"
                                                variant="subtle"
                                                onClick={() => navigate("/advisor-assignments")}
                                            >
                                                Manage
                                            </Button>
                                        )}
                                    </Group>
                                    <Group gap={8}>
                                        {links.map(({ label, icon: Icon, to }) => (
                                            <Button
                                                key={to}
                                                className="student-record"
                                                px={12}
                                                variant="light"
                                                leftSection={<Icon size={17} />}
                                                onClick={() => navigate(to)}
                                            >
                                                {label}
                                            </Button>
                                        ))}
                                    </Group>
                                </Group>
                            </>
                        )}
                    </Paper>
                </Tabs.Panel>

                {showExtraHours && (
                    <Tabs.Panel value="extra-hours">
                        <ExtraHoursHistory studentId={student.studentId} bare />
                    </Tabs.Panel>
                )}

                {showAdvisors && (
                    <Tabs.Panel value="advisors">
                        <AdvisorHistory history={student.advisorHistory} />
                    </Tabs.Panel>
                )}

                {showBachelor && (
                    <Tabs.Panel value="bachelor">
                        <div className="student-bachelor">
                            {eligibility && (
                                <Paper withBorder p="lg">
                                    <Section
                                        title="Bachelor-project eligibility"
                                        action={eligibilityBadge}
                                    >
                                        <Stack gap={8}>
                                            <Text fz="sm">{eligibility.reason}</Text>
                                            {eligibility.missingEnglishCourses.length > 0 && (
                                                <Text fz="sm" c="dimmed">
                                                    Incomplete English / RPW:{" "}
                                                    {eligibility.missingEnglishCourses.join(", ")}
                                                </Text>
                                            )}
                                            {eligibility.missingCourses.length > 0 && (
                                                <Text fz="sm" c="dimmed">
                                                    Incomplete semester 1–6 courses:{" "}
                                                    {eligibility.missingCourses.join(", ")}
                                                </Text>
                                            )}
                                            <Text fz="sm" c="dimmed">
                                                Unresolved failed courses from semesters 1–6:{" "}
                                                {eligibility.unresolvedFailedCourses}
                                            </Text>
                                        </Stack>
                                    </Section>
                                </Paper>
                            )}
                            {coordinator && !advising && (
                                <NormalBachelorAssignment studentId={student.studentId} />
                            )}
                            {/* Only the Coordinator may see the topic of every student. For
                                the others it appears when there is one to show. */}
                            <BachelorTopicAssignment
                                studentId={student.studentId}
                                showEmpty={coordinator}
                                advisorNote={advising}
                            />
                        </div>
                    </Tabs.Panel>
                )}
            </Tabs>
        </Stack>
    );
}

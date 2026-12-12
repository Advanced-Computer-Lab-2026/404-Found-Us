import type { ReactNode } from "react";
import { Box, Button, Divider, Group, Paper, Stack, Tabs, Text, ThemeIcon } from "@mantine/core";
import {
    IconArrowUpRight,
    IconCalendar,
    IconClockHour4,
    IconFileText,
    IconHourglass,
    IconHistory,
    IconSchool,
    IconUser,
    IconUsers,
    IconBooks,
} from "@tabler/icons-react";
import { useNavigate, useSearchParams } from "react-router";
import type { StudentDetails } from "../api/students.ts";
import { getExtraHoursHistory } from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { BACHELOR_SEMESTER } from "../utils/bachelor.ts";
import { formatDateTime } from "../utils/format.ts";
import { AdvisingScheduleAction } from "./AdvisingScheduleAction.tsx";
import { AdvisorHistory } from "./AdvisorHistory.tsx";
import { BachelorTopicAssignment } from "./BachelorTopicAssignment.tsx";
import { ExtraHoursHistory } from "./ExtraHoursHistory.tsx";
import { NormalBachelorAssignment } from "./NormalBachelorAssignment.tsx";
import { CopyableEmail } from "./ui/CopyableEmail.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { TranscriptContent } from "../pages/TranscriptPage.tsx";
import { StudentElectivesPanel } from "./electives/StudentElectivesPanel.tsx";
import "./studentDetails.css";

/** One labelled fact in the strip under the title. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="student-fact">
            <Text component="dt" fz={13} fw={500} c="gray.7" mb={4}>
                {label}
            </Text>
            <Text component="dd" fz="sm" fw={600} m={0}>
                {children}
            </Text>
        </div>
    );
}

/** One part of the overview: a small title, then its facts in an outlined strip. */
function FactSection({
    title,
    icon: Icon,
    action,
    note,
    children,
}: {
    title: string;
    /** A small brand-coloured icon before the title: the section's one touch of colour. */
    icon: typeof IconUser;
    action?: ReactNode;
    /** A line under the strip, such as a rule that applies to it. */
    note?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Box component="section" aria-label={title}>
            <Group justify="space-between" mb={8} mih={26}>
                <Group gap={8} wrap="nowrap">
                    <ThemeIcon size={24} radius="md" variant="filled" color="brand" aria-hidden>
                        <Icon size={15} />
                    </ThemeIcon>
                    <Text component="h2" fz="sm" fw={700} m={0}>
                        {title}
                    </Text>
                </Group>
                {action}
            </Group>
            <dl className="student-facts student-facts--section">{children}</dl>
            {note}
        </Box>
    );
}

/** Several values in one cell, one per line, as plain text. */
function Lines({ items }: { items: string[] }) {
    return (
        <Stack component="span" gap={2}>
            {items.map((item) => (
                <span key={item}>{item}</span>
            ))}
        </Stack>
    );
}

/**
 * Req 9: a student's details, for the Coordinator, an Administrator or an
 * Advisor. Under the page title (the student's name, set by the page) come who
 * they are and every action in one row, then tabs: an overview of the
 * schedule, credit hours and advising, then the histories and the bachelor
 * project, each shown only when there is something in it.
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
        Boolean(extraHours.error) ||
        Boolean(extraHours.data && extraHours.data.requests.length > 0);
    const showAdvisors = advising && (student.advisorHistory ?? []).length > 0;
    // Req 55-56: the Advisor and the Coordinator read an advising student's transcript here.
    const showTranscript = advising && (advisor || coordinator);
    const showBachelor =
        student.currentSemester >= BACHELOR_SEMESTER && (coordinator || Boolean(eligibility));
    const showCredit = advising || Boolean(allowance) || Boolean(student.creditAllowanceError);
    // Req 138: a 9th- or 10th-semester advising student's elective survey and recommendations.
    // Req 139: the Coordinator also opens a Normal Student's, to approve or reject their choices.
    const showElectives =
        (advising ? advisor || coordinator : coordinator) &&
        [9, 10].includes(student.currentSemester);

    // The student's other pages, as outlined buttons beside the main action.
    // The open tab is kept in the URL (?tab=transcript), so links can open one.
    const [params, setParams] = useSearchParams();
    const tabs = [
        "overview",
        showTranscript && "transcript",
        showExtraHours && "extra-hours",
        showAdvisors && "advisors",
        showBachelor && "bachelor",
        showElectives && "electives",
    ].filter(Boolean);
    const requested = params.get("tab");
    const tab = requested && tabs.includes(requested) ? requested : "overview";
    function selectTab(value: string | null) {
        // A page tab opens that page instead of switching the content here.
        const page = pageTabs.find((entry) => entry.value === value);
        if (page) {
            navigate(page.to);
            return;
        }
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (!value || value === "overview") next.delete("tab");
                else next.set("tab", value);
                return next;
            },
            { replace: true },
        );
    }

    // Req 54-56 and Req 123: tabs that open the student's own pages.
    const pageTabs = [
        {
            value: "page:academic",
            label: "Academic history",
            icon: IconHistory,
            to: `/advising-students/${id}/academic-history`,
            shown: advising,
        },
        {
            value: "page:schedule-history",
            label: "Schedule history",
            icon: IconCalendar,
            to: `/schedule-history/${id}`,
            shown: advising && (coordinator || administrator),
        },
    ].filter((page) => page.shown);

    const links = [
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
    ].filter((link) => link.shown);

    return (
        <Stack gap="var(--student-gap)" className="student-workspace">
            {/* Who the student is: every fact on one line, across the page. */}
            <dl className="student-facts student-facts--full">
                <Fact label="Student ID">{student.studentId}</Fact>
                <Fact label="Major">{student.major}</Fact>
                <Fact label="Semester">{student.currentSemester}</Fact>
                <Fact label="Student type">{student.studentType}</Fact>
                <Fact label="GPA">{student.gpa != null ? student.gpa.toFixed(2) : "—"}</Fact>
                <Fact label="Completed hours">{student.completedHours ?? "—"}</Fact>
                <Fact label="GUC email">
                    <CopyableEmail email={student.email} plain />
                </Fact>
                {/* Admins and the Coordinator manage accounts (Req 8, 10); others
                    only need to know when the student cannot log in. */}
                {(administrator || coordinator || !student.isActive) && (
                    <Fact label="Account">
                        <StatusBadge status={student.isActive ? "Active" : "Inactive"} />
                    </Fact>
                )}
            </dl>

            <Tabs value={tab} onChange={selectTab} keepMounted={false}>
                <Tabs.List mb="var(--student-gap)">
                    <Tabs.Tab value="overview" leftSection={<IconUser size={16} />}>
                        Overview
                    </Tabs.Tab>
                    {pageTabs.map(({ value, label, icon: Icon }) => (
                        <Tabs.Tab
                            key={value}
                            value={value}
                            leftSection={<Icon size={16} />}
                            rightSection={<IconArrowUpRight size={14} aria-hidden />}
                            aria-label={`${label} (opens its page)`}
                        >
                            {label}
                        </Tabs.Tab>
                    ))}
                    {showTranscript && (
                        <Tabs.Tab value="transcript" leftSection={<IconFileText size={16} />}>
                            Transcript
                        </Tabs.Tab>
                    )}
                    {showExtraHours && (
                        <Tabs.Tab value="extra-hours" leftSection={<IconClockHour4 size={16} />}>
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
                    {showElectives && (
                        <Tabs.Tab value="electives" leftSection={<IconBooks size={16} />}>
                            Electives
                        </Tabs.Tab>
                    )}
                    {/* Right end of the tab bar: the pages about this student, then the
                        account action. */}
                    <div className="student-tab-actions">
                        <Group gap={8} wrap="nowrap">
                            {links.map(({ label, icon: Icon, to }) => (
                                <Button
                                    key={to}
                                    variant="default"
                                    leftSection={<Icon size={17} />}
                                    onClick={() => navigate(to)}
                                >
                                    {label}
                                </Button>
                            ))}
                            {advising && (coordinator || advisor) && (
                                <AdvisingScheduleAction studentId={student.studentId} />
                            )}
                            {/* Req 31: a read-only view of the weekly schedule. The Coordinator's
                                advising students open theirs through the schedule action above. */}
                            {((!advising && coordinator) || administrator) && (
                                <Button
                                    variant="light"
                                    leftSection={<IconCalendar size={17} />}
                                    onClick={() => navigate(`/schedule?student=${id}`)}
                                >
                                    View schedule
                                </Button>
                            )}
                        </Group>
                    </div>
                </Tabs.List>

                <Tabs.Panel value="overview">
                    <Stack gap={22}>
                        <FactSection title="Schedule" icon={IconCalendar}>
                            <Fact label="Workflow status">
                                {student.workflowStatus || "Not Started"}
                            </Fact>
                            {(advising || student.scheduleStatus) && (
                                <Fact label="Schedule status">
                                    {student.scheduleStatus ?? "Not Started"}
                                </Fact>
                            )}
                            <Fact label="Blocking step">{student.blockingStep || "None"}</Fact>
                            <Fact label="Last updated">{formatDateTime(student.lastUpdated)}</Fact>
                        </FactSection>
                        {/* Line between Schedule and Credit hours (only when Credit hours shows) */}
                        {showCredit && <Divider mt={-12} />}
                        {showCredit && (
                            <FactSection
                                title="Credit hours"
                                icon={IconHourglass}
                                note={
                                    <>
                                        {student.creditAllowanceError && (
                                            <Text fz="xs" c="red.8" mt={8} role="alert">
                                                {student.creditAllowanceError}
                                            </Text>
                                        )}
                                        {allowance?.isOnProbation && (
                                            <Text fz="xs" c="orange.9" mt={8}>
                                                Probation reduces the standard allowance by 25%,
                                                rounded up. Extra hours are not permitted.
                                            </Text>
                                        )}
                                    </>
                                }
                            >
                                <Fact label="Allowed hours">
                                    {allowance ? allowance.effectiveAllowedHours : "Unavailable"}
                                </Fact>
                                <Fact label="Standard allowance">
                                    {allowance ? allowance.standardHours : "Unavailable"}
                                </Fact>
                                <Fact label="Approved extra hours">
                                    {allowance?.approvedExtraHours
                                        ? `${allowance.approvedExtraHours}, settled`
                                        : "None"}
                                </Fact>
                                {advising && (
                                    <>
                                        <Fact label="Extra-hours approval">
                                            {student.extraHours.approval}
                                        </Fact>
                                        <Fact label="Extra-hours settlement">
                                            {student.extraHours.settlement}
                                        </Fact>
                                    </>
                                )}
                            </FactSection>
                        )}

                        {/* Line between the sections above and Advising */}
                        <Divider mt={-12} />

                        <FactSection
                            title={advising ? "Advising" : "Standing & requests"}
                            icon={IconUser}
                            note={
                                showBachelor &&
                                eligibility && (
                                    <Text fz="xs" c="dimmed" mt={8}>
                                        Bachelor project: {eligibility.reason}
                                    </Text>
                                )
                            }
                            action={
                                advising &&
                                coordinator && (
                                    <Button
                                        size="xs"
                                        // Light fill so it reads as a button, not plain text
                                        variant="light"
                                        leftSection={<IconUsers size={14} />}
                                        onClick={() => navigate("/advisor-assignments")}
                                    >
                                        Manage advisor
                                    </Button>
                                )
                            }
                        >
                            {/* Normal students have no advisor. */}
                            {advising && (
                                <Fact label="Advisor">
                                    {student.assignedAdvisor?.fullName ?? (
                                        <Text span inherit c="dimmed" fw={400}>
                                            Not assigned yet
                                        </Text>
                                    )}
                                </Fact>
                            )}
                            <Fact label="Academic standing">{student.academicStanding || "—"}</Fact>
                            {advising && (
                                <Fact label="Advising reasons">
                                    {reasons.length > 0 ? <Lines items={reasons} /> : "None"}
                                </Fact>
                            )}
                            <Fact label="Pending requests">
                                {pending.length > 0 ? <Lines items={pending} /> : "None"}
                            </Fact>
                            {showBachelor && eligibility && (
                                <Fact label="Bachelor project">
                                    {eligibility.eligible ? "Eligible" : "Not eligible"}
                                </Fact>
                            )}
                        </FactSection>
                    </Stack>
                </Tabs.Panel>

                {showTranscript && (
                    <Tabs.Panel value="transcript">
                        <TranscriptContent studentId={student.studentId} />
                    </Tabs.Panel>
                )}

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
                                    <Group justify="space-between" mb={12}>
                                        <Text component="h2" fw={700} fz="md" m={0}>
                                            Bachelor-project eligibility
                                        </Text>
                                        {eligibilityBadge}
                                    </Group>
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

                {showElectives && (
                    <Tabs.Panel value="electives">
                        <StudentElectivesPanel studentId={student.studentId} />
                    </Tabs.Panel>
                )}
            </Tabs>

            {/* Req 10: last on the page and apart from the rest. Deactivating blocks sign-in
                and keeps every record. */}
            {administrator && (
                <section
                    className="student-danger"
                    data-inactive={!student.isActive || undefined}
                    aria-label="Account"
                >
                    <div>
                        <Text fw={600} fz="sm" c={student.isActive ? "red.8" : undefined}>
                            {student.isActive ? "Deactivate account" : "Activate account"}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {student.isActive
                                ? "The student is signed out and cannot sign in. Their academic, scheduling and audit history is kept."
                                : "The account is inactive. Activating it lets the student sign in again."}
                        </Text>
                    </div>
                    <Button
                        variant="outline"
                        color={student.isActive ? "red" : "green"}
                        onClick={onToggleStatus}
                        loading={updatingStatus}
                    >
                        {student.isActive ? "Deactivate" : "Activate"}
                    </Button>
                </section>
            )}
        </Stack>
    );
}

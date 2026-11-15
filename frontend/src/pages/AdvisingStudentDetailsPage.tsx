
import {
    useEffect,
    useState,
    type ComponentType,
} from "react";
import {
    useNavigate,
    useParams,
} from "react-router";
import {
    Box,
    Button,
    Divider,
    Flex,
    Grid,
    Loader,
    Paper,
    Stack,
    Text,
    Title,
    Badge,
    Modal,
    Group,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconUser,
    IconSchool,
    IconCalendar,
    IconChecklist,
    IconAlertCircle,
    IconHistory,
    IconFileText,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { AdvisorHistoryCard } from "../components/AdvisorHistoryCard.tsx";

import {
    getStudentById,
    updateAccountStatus,
    type StudentDetails,
} from "../api/students.ts";

import {
    getAdvisingStudent,
    type AdvisingStudentDetails,
} from "../api/advisors.ts";

import { useAuth } from "../context/AuthContext.tsx";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import "./advisingWorkspace.css";

function statusColor(status: string): string {
    if (status === "Approved" || status === "Settled") return "green";
    if (status === "No request" || status === "Not applicable") return "gray";
    return "yellow";
}

function scheduleStatusColor(status: string): string {
    if (status === "Processed") return "green";
    if (status === "Ready to Process" || status === "Ready for Student Review") {
        return "blue";
    }
    if (status === "Not Started") return "gray";
    return "yellow";
}

function InfoField({
    label,
    value,
    icon: Icon,
}: {
    label: string;
    value: string | number | null;
    icon?: ComponentType<{ size?: number; color?: string }>;
}) {
    return (
        <Box className="student-info-field">
            <Text fz={12} c="dimmed" fw={500} mb={4}>
                {label}
            </Text>
            <Flex align="center" gap={8}>
                {Icon && (
                    <Icon size={16} color="var(--mantine-color-dimmed)" />
                )}
                <Text fz={14} fw={600}>
                    {value ?? "—"}
                </Text>
            </Flex>
        </Box>
    );
}

export function StudentDetailsPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const navigate = useNavigate();
    const { user: currentUser } = useAuth();

    const [student, setStudent] = useState<StudentDetails | null>(null);
    const [advisingDetails, setAdvisingDetails] =
        useState<AdvisingStudentDetails | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const [confirmOpened, setConfirmOpened] = useState(false);
    const [successOpened, setSuccessOpened] = useState(false);

    const isAdvisor = currentUser?.role === "Advisor";
    const backTo = isAdvisor ? "/advising-students" : "/students";
    const backLabel = isAdvisor
        ? "Back to Advising Students"
        : "Back to Directory";

    useEffect(() => {
        let cancelled = false;

        async function loadStudent() {
            if (!studentId) {
                setError("Student ID is missing.");
                setLoading(false);
                return;
            }

            try {
                setLoading(true);
                setError(null);

                // Fetch the existing student information and
                // the calculated advising information together.
                const [studentData, advisingData] = await Promise.all([
                    getStudentById(studentId),
                    getAdvisingStudent(studentId),
                ]);

                if (!cancelled) {
                    setStudent(studentData);
                    setAdvisingDetails(advisingData);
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

        loadStudent();

        return () => {
            cancelled = true;
        };
    }, [studentId, currentUser?.role, currentUser?.id]);

    async function handleToggleStatus() {
        if (!student) return;

        const nextStatus = !student.isActive;

        if (nextStatus === false) {
            setConfirmOpened(true);
            return;
        }

        await performStatusUpdate(nextStatus);
    }

    async function confirmDeactivation() {
        setConfirmOpened(false);
        await performStatusUpdate(false);
    }

    async function performStatusUpdate(nextStatus: boolean) {
        if (!student) return;

        try {
            setUpdating(true);

            await updateAccountStatus(student.id, nextStatus);

            setStudent((prev) =>
                prev ? { ...prev, isActive: nextStatus } : null,
            );

            setSuccessOpened(true);
        } catch (err) {
            alert(
                err instanceof Error
                    ? err.message
                    : "Failed to update account status.",
            );
        } finally {
            setUpdating(false);
        }
    }

    if (loading) {
        return (
            <Flex justify="center" align="center" h="calc(100vh - 100px)">
                <Loader color="brand" />
            </Flex>
        );
    }

    if (error || !student) {
        return (
            <Stack align="center" justify="center" h="calc(100vh - 100px)">
                <IconAlertCircle size={48} color="red" />

                <Text fz="lg" fw={600}>
                    {error || "Student not found"}
                </Text>

                <Button
                    variant="outline"
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate(backTo)}
                >
                    {backLabel}
                </Button>
            </Stack>
        );
    }

    const isAdvising = student.studentType === "Advising";

    const studentPath =
        `/advising-students/${encodeURIComponent(student.studentId)}`;

    const pendingRequests = student.pendingRequestTypes ?? [];

    const calculatedReasons =
        advisingDetails?.advisingReasons ?? student.advisingReasons ?? [];

    const creditAllowance = advisingDetails?.creditAllowance;
    const allowanceError = advisingDetails?.creditAllowanceError;

    const bachelorEligibility =
        advisingDetails?.bachelorProjectEligibility;

    return (
        <Stack gap={24} className="student-details-page">
            <AppHeader
                title="Student overview"
                subtitle="Academic information, advising progress and schedule management"
            />

            <Button
                variant="subtle"
                color="gray"
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate(backTo)}
                style={{ width: "fit-content" }}
            >
                {backLabel}
            </Button>

            {isAdvising && (
                <Flex
                    className="student-actions"
                    justify="space-between"
                    align="flex-start"
                    gap="md"
                    wrap="wrap"
                >
                    <Stack gap={12}>
                        <Box>
                            <Text fw={600} fz={16}>
                                Advising workspace
                            </Text>

                            <Text fz={13} c="dimmed">
                                Review academic records or continue building
                                the student’s schedule.
                            </Text>
                        </Box>

                        <Group gap="sm">
                            <Button
                                variant="light"
                                color="brand"
                                leftSection={<IconHistory size={18} />}
                                onClick={() =>
                                    navigate(`${studentPath}/academic-history`)
                                }
                            >
                                Academic History
                            </Button>

                            <Button
                                variant="light"
                                color="brand"
                                leftSection={<IconFileText size={18} />}
                                onClick={() =>
                                    navigate(`${studentPath}/transcript`)
                                }
                            >
                                Transcript
                            </Button>
                        </Group>

                        {student.academicStanding === "Probation" && (
                            <Text fz={13} c="orange.8">
                                Extra hours are unavailable for students on
                                probation.
                            </Text>
                        )}
                    </Stack>

                    {(currentUser?.role === "Advisor" ||
                        currentUser?.role === "Coordinator") && (
                        <AdvisingScheduleAction
                            studentId={student.studentId}
                        />
                    )}
                </Flex>
            )}

            <Grid align="flex-start">
                <Grid.Col span={{ base: 12, md: 4, xl: 3 }}>
                    <Paper
                        className="student-identity"
                        radius={24}
                        p="xl"
                        withBorder
                        style={{
                            borderColor: "var(--mantine-color-gray-1)",
                        }}
                    >
                        <Stack align="center" gap="md" mb="xl">
                            <Box
                                w={100}
                                h={100}
                                style={{
                                    borderRadius: "50%",
                                    background: "var(--mantine-color-brand-0)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 32,
                                    fontWeight: 600,
                                    color: "var(--mantine-color-brand)",
                                }}
                            >
                                {student.fullName
                                    .split(/\s+/)
                                    .slice(0, 2)
                                    .map((p) => p[0]?.toUpperCase())
                                    .join("")}
                            </Box>

                            <Text fw={700} fz="xl" ta="center">
                                {student.fullName}
                            </Text>

                            <Text fz="sm" c="dimmed" ta="center">
                                {student.email}
                            </Text>
                        </Stack>

                        <Divider mb="lg" />

                        <Stack gap="lg">
                            <InfoField
                                label="Student ID"
                                value={student.studentId}
                                icon={IconUser}
                            />

                            <InfoField
                                label="Student Type"
                                value={student.studentType}
                            />

                            <InfoField
                                label="Major"
                                value={student.major}
                                icon={IconSchool}
                            />

                            <InfoField
                                label="Semester"
                                value={`Sem ${student.currentSemester}`}
                                icon={IconCalendar}
                            />
                        </Stack>
                    </Paper>
                </Grid.Col>

                <Grid.Col span={{ base: 12, md: 8, xl: 9 }}>
                    <Stack gap="lg" className="student-detail-cards">
                        {/* Academic and advising status */}
                        <Paper
                            radius={24}
                            p="xl"
                            withBorder
                            style={{
                                borderColor: "var(--mantine-color-gray-1)",
                            }}
                        >
                            <Title order={4} mb="lg">
                                Academic & advising status
                            </Title>

                            <Grid>
                                <Grid.Col span={6}>
                                    <InfoField
                                        label="Academic Standing"
                                        value={student.academicStanding}
                                        icon={IconChecklist}
                                    />
                                </Grid.Col>

                                <Grid.Col span={6}>
                                    <Box>
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            fw={500}
                                            mb={4}
                                        >
                                            Workflow Status
                                        </Text>

                                        <Badge variant="light" color="brand">
                                            {student.workflowStatus}
                                        </Badge>
                                    </Box>
                                </Grid.Col>

                                <Grid.Col span={6}>
                                    <Box>
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            fw={500}
                                            mb={4}
                                        >
                                            Account Status
                                        </Text>

                                        <Badge
                                            color={
                                                student.isActive
                                                    ? "green"
                                                    : "red"
                                            }
                                            variant="filled"
                                        >
                                            {student.isActive
                                                ? "Active"
                                                : "Inactive"}
                                        </Badge>
                                    </Box>
                                </Grid.Col>

                                <Grid.Col span={12}>
                                    <Divider my="md" />
                                </Grid.Col>

                                <Grid.Col span={12}>
                                    <InfoField
                                        label="Blocking Step"
                                        value={student.blockingStep}
                                    />
                                </Grid.Col>

                                <Grid.Col span={12}>
                                    <InfoField
                                        label="Last Updated"
                                        value={
                                            student.lastUpdated
                                                ? new Date(
                                                      student.lastUpdated,
                                                  ).toLocaleString()
                                                : null
                                        }
                                    />
                                </Grid.Col>
                            </Grid>
                        </Paper>

                        {/* Requirement 59: Calculated credit allowance */}
                        {isAdvising && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Credit-hour allowance
                                </Title>

                                {creditAllowance ? (
                                    <>
                                        <Grid>
                                            <Grid.Col span={6}>
                                                <InfoField
                                                    label="Standard Credit Hours"
                                                    value={`${creditAllowance.standardHours} hours`}
                                                />
                                            </Grid.Col>

                                            <Grid.Col span={6}>
                                                <InfoField
                                                    label="Allowed Credit Hours"
                                                    value={`${creditAllowance.allowedHours} hours`}
                                                />
                                            </Grid.Col>
                                        </Grid>

                                        <Box mt="md">
                                            <Badge
                                                color={
                                                    creditAllowance.isOnProbation
                                                        ? "orange"
                                                        : "green"
                                                }
                                                variant="light"
                                            >
                                                {creditAllowance.isOnProbation
                                                    ? "Probation allowance applied"
                                                    : "Standard allowance"}
                                            </Badge>
                                        </Box>

                                        {creditAllowance.isOnProbation && (
                                            <Text
                                                fz={13}
                                                c="orange.8"
                                                mt="sm"
                                            >
                                                The allowed hours have been
                                                reduced because the student is
                                                on probation.
                                            </Text>
                                        )}
                                    </>
                                ) : (
                                    <Text fz={14} c="dimmed">
                                        {allowanceError ||
                                            "Credit-hour allowance is not available."}
                                    </Text>
                                )}
                            </Paper>
                        )}

                        {/* Requirement 59: Actual schedule status */}
                        {isAdvising && advisingDetails && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Advising schedule status
                                </Title>

                                <Flex align="center" gap="sm" wrap="wrap">
                                    <Badge
                                        size="lg"
                                        variant="light"
                                        color={scheduleStatusColor(
                                            advisingDetails.scheduleStatus,
                                        )}
                                    >
                                        {advisingDetails.scheduleStatus}
                                    </Badge>
                                </Flex>

                                <Text fz={13} c="dimmed" mt="sm">
                                    This is the calculated status of the
                                    student's advising schedule.
                                </Text>
                            </Paper>
                        )}

                        {/* Requirement 59: Bachelor Project eligibility */}
                        {isAdvising && bachelorEligibility && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Bachelor Project eligibility
                                </Title>

                                <Flex
                                    align="center"
                                    gap="sm"
                                    wrap="wrap"
                                    mb="md"
                                >
                                    <Badge
                                        size="lg"
                                        variant="light"
                                        color={
                                            bachelorEligibility.eligible
                                                ? "green"
                                                : "red"
                                        }
                                    >
                                        {bachelorEligibility.eligible
                                            ? "Eligible"
                                            : "Not Eligible"}
                                    </Badge>
                                </Flex>

                                <Text fz={14} mb="md">
                                    {bachelorEligibility.reason}
                                </Text>

                                <Grid>
                                    <Grid.Col span={6}>
                                        <InfoField
                                            label="Required Courses Completed"
                                            value={
                                                bachelorEligibility.completedRequiredCourses
                                                    ? "Yes"
                                                    : "No"
                                            }
                                        />
                                    </Grid.Col>

                                    <Grid.Col span={6}>
                                        <InfoField
                                            label="English Courses Completed"
                                            value={
                                                bachelorEligibility.englishCoursesCompleted
                                                    ? "Yes"
                                                    : "No"
                                            }
                                        />
                                    </Grid.Col>

                                    <Grid.Col span={12}>
                                        <InfoField
                                            label="Unresolved Failed Courses"
                                            value={
                                                bachelorEligibility.unresolvedFailedCourses
                                            }
                                        />
                                    </Grid.Col>
                                </Grid>

                                {bachelorEligibility.missingCourses.length >
                                    0 && (
                                    <Box mt="md">
                                        <Text fw={600} fz={13} mb="xs">
                                            Missing required courses
                                        </Text>

                                        <Stack gap={4}>
                                            {bachelorEligibility.missingCourses.map(
                                                (course, index) => (
                                                    <Text
                                                        key={`${course}-${index}`}
                                                        fz={13}
                                                        c="red.7"
                                                    >
                                                        • {course}
                                                    </Text>
                                                ),
                                            )}
                                        </Stack>
                                    </Box>
                                )}

                                {bachelorEligibility.missingEnglishCourses
                                    .length > 0 && (
                                    <Box mt="md">
                                        <Text fw={600} fz={13} mb="xs">
                                            Missing English courses
                                        </Text>

                                        <Stack gap={4}>
                                            {bachelorEligibility.missingEnglishCourses.map(
                                                (course, index) => (
                                                    <Text
                                                        key={`${course}-${index}`}
                                                        fz={13}
                                                        c="red.7"
                                                    >
                                                        • {course}
                                                    </Text>
                                                ),
                                            )}
                                        </Stack>
                                    </Box>
                                )}
                            </Paper>
                        )}

                        {/* Administrator account management */}
                        {currentUser?.role === "Administrator" && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Account Management
                                </Title>

                                <Flex
                                    align="center"
                                    justify="space-between"
                                >
                                    <Box>
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            fw={500}
                                            mb={4}
                                        >
                                            Current Status
                                        </Text>

                                        <Badge
                                            color={
                                                student.isActive
                                                    ? "green"
                                                    : "red"
                                            }
                                            variant="filled"
                                        >
                                            {student.isActive
                                                ? "Active"
                                                : "Inactive"}
                                        </Badge>
                                    </Box>

                                    <Button
                                        color={
                                            student.isActive ? "red" : "green"
                                        }
                                        variant="filled"
                                        onClick={handleToggleStatus}
                                        loading={updating}
                                    >
                                        {student.isActive
                                            ? "Deactivate Account"
                                            : "Activate Account"}
                                    </Button>
                                </Flex>
                            </Paper>
                        )}

                        {/* Assigned advisor */}
                        {student.assignedAdvisor && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Assigned Advisor
                                </Title>

                                <Flex align="center" gap="md">
                                    <Box
                                        w={48}
                                        h={48}
                                        style={{
                                            borderRadius: "50%",
                                            background:
                                                "var(--mantine-color-gray-1)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        <IconUser
                                            size={24}
                                            color="var(--mantine-color-dimmed)"
                                        />
                                    </Box>

                                    <Box>
                                        <Text fw={600}>
                                            {student.assignedAdvisor.fullName}
                                        </Text>

                                        <Text fz="sm" c="dimmed">
                                            {student.assignedAdvisor.email}
                                        </Text>
                                    </Box>
                                </Flex>
                            </Paper>
                        )}

                        <AdvisorHistoryCard student={student} />

                        {/* Calculated advising reasons */}
                        {calculatedReasons.length > 0 && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Advising Reasons
                                </Title>

                                <Flex gap="sm" wrap="wrap">
                                    {calculatedReasons.map((reason, idx) => (
                                        <Badge
                                            key={idx}
                                            variant="outline"
                                            color="gray"
                                        >
                                            {reason}
                                        </Badge>
                                    ))}
                                </Flex>
                            </Paper>
                        )}

                        {/* Pending requests */}
                        {isAdvising && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Pending Requests
                                </Title>

                                {pendingRequests.length === 0 ? (
                                    <Text fz={14} c="dimmed">
                                        No pending requests
                                    </Text>
                                ) : (
                                    <Stack gap="sm">
                                        {pendingRequests.map((request) => (
                                            <Flex
                                                key={request}
                                                align="center"
                                                justify="space-between"
                                                gap="md"
                                            >
                                                <Text fw={600}>
                                                    {request}
                                                </Text>

                                                <Badge
                                                    variant="light"
                                                    color="yellow"
                                                >
                                                    Pending
                                                </Badge>
                                            </Flex>
                                        ))}

                                        {student.blockingStep && (
                                            <Text
                                                fz={13}
                                                c="dimmed"
                                                mt={4}
                                            >
                                                {student.blockingStep}
                                            </Text>
                                        )}
                                    </Stack>
                                )}
                            </Paper>
                        )}

                        {/* Extra hours */}
                        {isAdvising && (
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-1)",
                                }}
                            >
                                <Title order={4} mb="lg">
                                    Extra Hours
                                </Title>

                                <Grid>
                                    <Grid.Col span={6}>
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            fw={500}
                                            mb={4}
                                        >
                                            Approval Status
                                        </Text>

                                        <Badge
                                            variant="light"
                                            color={statusColor(
                                                student.extraHours.approval,
                                            )}
                                        >
                                            {student.extraHours.approval}
                                        </Badge>
                                    </Grid.Col>

                                    <Grid.Col span={6}>
                                        <Text
                                            fz={12}
                                            c="dimmed"
                                            fw={500}
                                            mb={4}
                                        >
                                            Settlement Status
                                        </Text>

                                        <Badge
                                            variant="light"
                                            color={statusColor(
                                                student.extraHours.settlement,
                                            )}
                                        >
                                            {student.extraHours.settlement}
                                        </Badge>
                                    </Grid.Col>
                                </Grid>
                            </Paper>
                        )}

                        {/* Account deactivation confirmation */}
                        <Modal
                            opened={confirmOpened}
                            onClose={() => setConfirmOpened(false)}
                            title="Confirm Account Deactivation"
                            centered
                            radius={24}
                        >
                            <Stack gap="md">
                                <Text>
                                    Are you sure you want to deactivate this
                                    account? The user will no longer be able
                                    to log in.
                                </Text>

                                <Group justify="flex-end" mt="xl">
                                    <Button
                                        variant="subtle"
                                        onClick={() =>
                                            setConfirmOpened(false)
                                        }
                                    >
                                        Cancel
                                    </Button>

                                    <Button
                                        color="red"
                                        onClick={confirmDeactivation}
                                    >
                                        Deactivate Account
                                    </Button>
                                </Group>
                            </Stack>
                        </Modal>
                    </Stack>
                </Grid.Col>
            </Grid>

            {/* Account update success message */}
            <Modal
                opened={successOpened}
                onClose={() => setSuccessOpened(false)}
                title="Success!"
                centered
                radius={24}
            >
                <Stack gap="md">
                    <Text>
                        The account status has been updated successfully.
                    </Text>
                </Stack>
            </Modal>
        </Stack>
    );
}

import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    Avatar,
    Badge,
    Box,
    Button,
    Divider,
    Flex,
    Grid,
    Group,
    Modal,
    Stack,
    Text,
} from "@mantine/core";
import {
    IconUser,
    IconSchool,
    IconCalendar,
    IconChecklist,
    IconHistory,
    IconFileText,
} from "@tabler/icons-react";
import {
    PageBack,
    PageStack,
    Panel,
    Field,
    RecordRow,
    LoadingState,
    ErrorState,
} from "../components/ui/index.tsx";
import { AdvisorHistoryCard } from "../components/AdvisorHistoryCard.tsx";
import { getStudentById, updateAccountStatus, type StudentDetails } from "../api/students.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { statusColor } from "../components/ui/status.ts";

function InfoField({
    label,
    value,
    icon: Icon,
}: {
    label: string;
    value: string | number | null;
    icon?: typeof IconUser;
}) {
    return (
        <Field label={label}>
            <Flex align="center" gap={8}>
                {Icon && <Icon size={16} color="var(--app-text-muted)" />}
                <Text fz={14} fw={600}>
                    {value || "-"}
                </Text>
            </Flex>
        </Field>
    );
}

export function StudentDetailsPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const navigate = useNavigate();
    const { user: currentUser } = useAuth();
    const [student, setStudent] = useState<StudentDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const [confirmOpened, setConfirmOpened] = useState(false);
    const [successOpened, setSuccessOpened] = useState(false);

    // Advisors reach this page from their advising-students list.
    const isAdvisor = currentUser?.role === "Advisor";
    const backTo = isAdvisor ? "/advising-students" : "/students";

    useEffect(() => {
        async function loadStudent() {
            try {
                setLoading(true);
                const data = await getStudentById(studentId!);
                setStudent(data);
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to load student details.");
            } finally {
                setLoading(false);
            }
        }
        loadStudent();
    }, [studentId]);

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
        if (!student) return; // This also fixes your 'possibly null' error
        try {
            setUpdating(true);
            await updateAccountStatus(student.id, nextStatus);
            setStudent((prev) => (prev ? { ...prev, isActive: nextStatus } : null));

            // Replace alert with this:
            setSuccessOpened(true);
        } catch (err) {
            alert(err instanceof Error ? err.message : "Failed to update account status.");
        } finally {
            setUpdating(false);
        }
    }

    if (loading) {
        return (
            <PageStack>
                <LoadingState label="Loading student…" />
            </PageStack>
        );
    }

    if (error || !student) {
        return (
            <PageStack>
                <PageBack to={backTo} label="Back" />
                <ErrorState message={error || "Student not found"} />
            </PageStack>
        );
    }

    const isAdvising = student.studentType === "Advising";
    // Sub-pages for advising students live under /advising-students.
    const studentPath = `/advising-students/${encodeURIComponent(student.studentId)}`;
    const pendingRequests = student.pendingRequestTypes ?? [];
    const initials = student.fullName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");

    return (
        <PageStack>
            <PageBack to={backTo} label="Back" />

            {isAdvising && (
                <Flex justify="space-between" align="flex-start" gap="md" wrap="wrap">
                    <Group gap="sm">
                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconHistory size={18} />}
                            onClick={() => navigate(`${studentPath}/academic-history`)}
                        >
                            Academic History
                        </Button>

                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconFileText size={18} />}
                            onClick={() => navigate(`${studentPath}/transcript`)}
                        >
                            Transcript
                        </Button>

                        {/* Req 103: the student's own advisor plans it, in the 8th semester */}
                        {currentUser?.role === "Advisor" &&
                            student.assignedAdvisor?.id === currentUser.id &&
                            student.currentSemester === 8 && (
                                <Button
                                    variant="light"
                                    color="brand"
                                    leftSection={<IconSchool size={18} />}
                                    onClick={() => navigate(`${studentPath}/graduation-plan`)}
                                >
                                    Graduation plan
                                </Button>
                            )}
                    </Group>

                    {(currentUser?.role === "Advisor" || currentUser?.role === "Coordinator") && (
                        <AdvisingScheduleAction studentId={student.studentId} />
                    )}
                </Flex>
            )}

            <Grid>
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Panel>
                        <Stack align="center" gap="md" mb="xl">
                            <Avatar
                                size={100}
                                color="brand"
                                variant="light"
                                radius="50%"
                                fz={32}
                                fw={600}
                            >
                                {initials}
                            </Avatar>
                            <Text fw={600} fz={22} ta="center">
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
                            <InfoField label="Student Type" value={student.studentType} />
                            <InfoField label="Major" value={student.major} icon={IconSchool} />
                            <InfoField
                                label="Semester"
                                value={`Sem ${student.currentSemester}`}
                                icon={IconCalendar}
                            />
                        </Stack>
                    </Panel>
                </Grid.Col>

                <Grid.Col span={{ base: 12, md: 8 }}>
                    <Stack gap="lg">
                        <Panel title="Academic & Workflow Status">
                            <Grid>
                                <Grid.Col span={6}>
                                    <InfoField
                                        label="Academic Standing"
                                        value={student.academicStanding}
                                        icon={IconChecklist}
                                    />
                                </Grid.Col>
                                <Grid.Col span={6}>
                                    <Field label="Workflow Status">
                                        <Badge
                                            variant="light"
                                            color={statusColor(student.workflowStatus)}
                                        >
                                            {student.workflowStatus}
                                        </Badge>
                                    </Field>
                                </Grid.Col>
                                <Grid.Col span={6}>
                                    <Field label="Account Status">
                                        <Badge
                                            color={statusColor(
                                                student.isActive ? "Active" : "Inactive",
                                            )}
                                            variant="light"
                                        >
                                            {student.isActive ? "Active" : "Inactive"}
                                        </Badge>
                                    </Field>
                                </Grid.Col>
                                <Grid.Col span={12}>
                                    <Divider my="md" />
                                </Grid.Col>
                                <Grid.Col span={12}>
                                    <InfoField label="Blocking Step" value={student.blockingStep} />
                                </Grid.Col>
                                <Grid.Col span={12}>
                                    <InfoField
                                        label="Last Updated"
                                        value={
                                            student.lastUpdated
                                                ? new Date(student.lastUpdated).toLocaleString()
                                                : null
                                        }
                                    />
                                </Grid.Col>
                            </Grid>
                        </Panel>

                        {currentUser?.role === "Administrator" && (
                            <Panel title="Account Management">
                                <Flex align="center" justify="space-between" gap="md" wrap="wrap">
                                    <Field label="Current Status">
                                        <Badge
                                            color={statusColor(
                                                student.isActive ? "Active" : "Inactive",
                                            )}
                                            variant="light"
                                        >
                                            {student.isActive ? "Active" : "Inactive"}
                                        </Badge>
                                    </Field>
                                    <Button
                                        color={student.isActive ? "red" : "brand"}
                                        variant={student.isActive ? "light" : "filled"}
                                        onClick={handleToggleStatus}
                                        loading={updating}
                                    >
                                        {student.isActive
                                            ? "Deactivate Account"
                                            : "Activate Account"}
                                    </Button>
                                </Flex>
                            </Panel>
                        )}

                        {student.assignedAdvisor && (
                            <Panel title="Assigned Advisor">
                                <RecordRow>
                                    <Flex align="center" gap="md">
                                        <Avatar size={48} color="gray" variant="light" radius="50%">
                                            <IconUser size={24} />
                                        </Avatar>
                                        <Box miw={0}>
                                            <Text fw={600}>{student.assignedAdvisor.fullName}</Text>
                                            <Text fz="sm" c="dimmed">
                                                {student.assignedAdvisor.email}
                                            </Text>
                                        </Box>
                                    </Flex>
                                </RecordRow>
                            </Panel>
                        )}

                        <AdvisorHistoryCard student={student} />

                        {student.advisingReasons && student.advisingReasons.length > 0 && (
                            <Panel title="Advising Reasons">
                                <Flex gap="sm" wrap="wrap">
                                    {student.advisingReasons.map((reason, idx) => (
                                        <Badge key={idx} variant="light" color="gray">
                                            {reason}
                                        </Badge>
                                    ))}
                                </Flex>
                            </Panel>
                        )}

                        {isAdvising && (
                            <Panel title="Pending Requests">
                                {pendingRequests.length === 0 ? (
                                    <Text fz={14} c="dimmed">
                                        No pending requests
                                    </Text>
                                ) : (
                                    <Stack gap="sm">
                                        {pendingRequests.map((request) => (
                                            <RecordRow key={request}>
                                                <Flex
                                                    align="center"
                                                    justify="space-between"
                                                    gap="md"
                                                >
                                                    <Text fw={600}>{request}</Text>
                                                    <Badge
                                                        variant="light"
                                                        color={statusColor("Pending")}
                                                    >
                                                        Pending
                                                    </Badge>
                                                </Flex>
                                            </RecordRow>
                                        ))}
                                        {student.blockingStep && (
                                            <Text fz={13} c="dimmed" mt={4}>
                                                {student.blockingStep}
                                            </Text>
                                        )}
                                    </Stack>
                                )}
                            </Panel>
                        )}

                        {isAdvising && (
                            <Panel title="Extra Hours">
                                <Grid>
                                    <Grid.Col span={6}>
                                        <Field label="Approval Status">
                                            <Badge
                                                variant="light"
                                                color={statusColor(student.extraHours.approval)}
                                            >
                                                {student.extraHours.approval}
                                            </Badge>
                                        </Field>
                                    </Grid.Col>
                                    <Grid.Col span={6}>
                                        <Field label="Settlement Status">
                                            <Badge
                                                variant="light"
                                                color={statusColor(student.extraHours.settlement)}
                                            >
                                                {student.extraHours.settlement}
                                            </Badge>
                                        </Field>
                                    </Grid.Col>
                                </Grid>
                            </Panel>
                        )}

                        <Modal
                            opened={confirmOpened}
                            onClose={() => setConfirmOpened(false)}
                            title="Confirm Account Deactivation"
                        >
                            <Stack gap="md">
                                <Text>
                                    Are you sure you want to deactivate this account? The user will
                                    no longer be able to log in.
                                </Text>
                                <Group justify="flex-end" mt="xl">
                                    <Button
                                        variant="default"
                                        onClick={() => setConfirmOpened(false)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button color="red" onClick={confirmDeactivation}>
                                        Deactivate Account
                                    </Button>
                                </Group>
                            </Stack>
                        </Modal>
                    </Stack>
                </Grid.Col>
            </Grid>

            <Modal opened={successOpened} onClose={() => setSuccessOpened(false)} title="Success!">
                <Stack gap="md">
                    <Text>The account status has been updated successfully.</Text>
                </Stack>
            </Modal>
        </PageStack>
    );
}

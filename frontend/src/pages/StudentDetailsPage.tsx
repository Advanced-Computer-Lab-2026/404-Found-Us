import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { useNavigate, useParams } from "react-router";
import {
    Box,
    Button,
    Divider,
    Flex,
    Loader,
    Paper,
    Stack,
    Text,
    Title,
    Badge,
    Modal,
    Group,
    SimpleGrid,
} from "@mantine/core";
import {
    IconUser,
    IconSchool,
    IconCalendar,
    IconChecklist,
    IconAlertCircle,
    IconHistory,
    IconFileText,
} from "@tabler/icons-react";
import { BackNavigation } from "../components/BackNavigation.tsx";
import { getStudentById, updateAccountStatus, type StudentDetails } from "../api/students.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
function statusColor(status: string): string {
    if (status === "Approved" || status === "Settled") return "green";
    if (status === "No request" || status === "Not applicable") return "gray";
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
        <Box>
            <Text fz={12} c="dimmed" fw={500} mb={4}>
                {label}
            </Text>
            <Flex align="center" gap={8}>
                {Icon && <Icon size={16} color="var(--mantine-color-dimmed)" />}
                <Text fz={14} fw={600}>
                    {value || "-"}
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
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const [confirmOpened, setConfirmOpened] = useState(false);
    const [successOpened, setSuccessOpened] = useState(false);

    // Advisors reach this page from their advising-students list.
    const isAdvisor = currentUser?.role === "Advisor";
    const backTo = isAdvisor ? "/advising-students" : "/students";
    const backLabel = isAdvisor ? "Back to Advising Students" : "Back to Directory";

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
                <BackNavigation label={backLabel} to={backTo} />
            </Stack>
        );
    }

    const isAdvising = student.studentType === "Advising";
    // Sub-pages for advising students live under /advising-students.
    const studentPath = `/advising-students/${encodeURIComponent(student.studentId)}`;
    const pendingRequests = student.pendingRequestTypes ?? [];

    return (
        <Stack gap="lg">
            <Flex justify="space-between" align="center" gap="md" wrap="wrap">
                <BackNavigation label={backLabel} to={backTo} />
                {isAdvising && (
                    <Group gap="sm">
                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconHistory size={17} />}
                            onClick={() => navigate(`${studentPath}/academic-history`)}
                        >
                            Academic History
                        </Button>
                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconFileText size={17} />}
                            onClick={() => navigate(`${studentPath}/transcript`)}
                        >
                            Transcript
                        </Button>
                        {currentUser?.role === "Advisor" &&
                            student.assignedAdvisor?.id === currentUser.id &&
                            student.currentSemester === 8 && (
                                <Button
                                    variant="light"
                                    color="brand"
                                    leftSection={<IconSchool size={17} />}
                                    onClick={() => navigate(`${studentPath}/graduation-plan`)}
                                >
                                    Graduation plan
                                </Button>
                            )}
                        {(currentUser?.role === "Advisor" ||
                            currentUser?.role === "Coordinator") && (
                            <AdvisingScheduleAction studentId={student.studentId} />
                        )}
                    </Group>
                )}
            </Flex>

            <Paper radius="lg" p="xl" withBorder>
                <Flex align="center" gap="lg" wrap="wrap">
                    <Box
                        w={72}
                        h={72}
                        style={{
                            borderRadius: "50%",
                            background: "var(--mantine-color-brand-0)",
                            display: "grid",
                            placeItems: "center",
                            fontSize: 24,
                            fontWeight: 700,
                            color: "var(--mantine-color-brand-7)",
                            flexShrink: 0,
                        }}
                    >
                        {student.fullName
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((part) => part[0]?.toUpperCase())
                            .join("")}
                    </Box>
                    <Box style={{ flex: "1 1 260px" }}>
                        <Text fw={700} fz={22}>
                            {student.fullName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {student.email}
                        </Text>
                        <Group gap={6} mt="sm">
                            <Badge variant="light" color="brand">
                                {student.studentType}
                            </Badge>
                            <Badge variant="light" color={student.isActive ? "green" : "red"}>
                                {student.isActive ? "Active" : "Inactive"}
                            </Badge>
                        </Group>
                    </Box>
                    <SimpleGrid
                        cols={{ base: 2, sm: 3 }}
                        spacing="xl"
                        style={{ flex: "1 1 420px" }}
                    >
                        <InfoField label="Student ID" value={student.studentId} icon={IconUser} />
                        <InfoField label="Major" value={student.major} icon={IconSchool} />
                        <InfoField
                            label="Semester"
                            value={`Sem ${student.currentSemester}`}
                            icon={IconCalendar}
                        />
                    </SimpleGrid>
                </Flex>

                <Divider my="xl" />

                <Title order={3} fz={18} mb="lg">
                    Academic & Workflow Status
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="xl">
                    <InfoField
                        label="Academic standing"
                        value={student.academicStanding}
                        icon={IconChecklist}
                    />
                    <Box>
                        <Text fz={12} c="dimmed" fw={500} mb={6}>
                            Workflow status
                        </Text>
                        <Badge variant="light" color="brand">
                            {student.workflowStatus}
                        </Badge>
                    </Box>
                    <InfoField label="Blocking step" value={student.blockingStep} />
                    <InfoField
                        label="Last updated"
                        value={
                            student.lastUpdated
                                ? new Date(student.lastUpdated).toLocaleString()
                                : null
                        }
                    />
                </SimpleGrid>

                {isAdvising && (
                    <>
                        <Divider my="xl" />
                        <Title order={3} fz={18} mb="lg">
                            Advisor History
                        </Title>
                        {student.advisorHistory.length === 0 ? (
                            student.assignedAdvisor ? (
                                <Flex justify="space-between" align="center" gap="md" wrap="wrap">
                                    <Box>
                                        <Text fz={14} fw={600}>
                                            {student.assignedAdvisor.fullName}
                                        </Text>
                                        <Text fz={12} c="dimmed">
                                            {student.assignedAdvisor.email}
                                        </Text>
                                    </Box>
                                    <Badge variant="light" color="brand" size="sm">
                                        Current
                                    </Badge>
                                </Flex>
                            ) : (
                                <Text fz={14} c="dimmed">
                                    No advisor assigned
                                </Text>
                            )
                        ) : (
                            <Stack gap="sm">
                                {student.advisorHistory.map((entry, index) => (
                                    <Flex
                                        key={`${entry.advisorId}-${index}`}
                                        justify="space-between"
                                        align="center"
                                        gap="md"
                                        wrap="wrap"
                                    >
                                        <Box>
                                            <Text fz={14} fw={600}>
                                                {entry.fullName}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                {entry.email}
                                            </Text>
                                        </Box>
                                        <Group gap="sm">
                                            <Text fz={12} c="dimmed">
                                                {new Date(entry.assignedAt).toLocaleDateString()} to{" "}
                                                {entry.unassignedAt
                                                    ? new Date(
                                                          entry.unassignedAt,
                                                      ).toLocaleDateString()
                                                    : "now"}
                                            </Text>
                                            {!entry.unassignedAt && (
                                                <Badge variant="light" color="brand" size="sm">
                                                    Current
                                                </Badge>
                                            )}
                                        </Group>
                                    </Flex>
                                ))}
                            </Stack>
                        )}

                        <Divider my="xl" />
                        <SimpleGrid cols={{ base: 1, md: 3 }} spacing="xl">
                            <Box>
                                <Title order={3} fz={18} mb="md">
                                    Advising Reasons
                                </Title>
                                {student.advisingReasons.length === 0 ? (
                                    <Text fz={14} c="dimmed">
                                        None recorded
                                    </Text>
                                ) : (
                                    <Flex gap={8} wrap="wrap">
                                        {student.advisingReasons.map((reason) => (
                                            <Badge
                                                key={reason}
                                                variant="light"
                                                color="gray"
                                                tt="none"
                                            >
                                                {reason}
                                            </Badge>
                                        ))}
                                    </Flex>
                                )}
                            </Box>
                            <Box>
                                <Title order={3} fz={18} mb="md">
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
                                                <Text fz={14} fw={600}>
                                                    {request}
                                                </Text>
                                                <Badge variant="light" color="yellow">
                                                    Pending
                                                </Badge>
                                            </Flex>
                                        ))}
                                    </Stack>
                                )}
                            </Box>
                            <Box>
                                <Title order={3} fz={18} mb="md">
                                    Extra Hours
                                </Title>
                                <SimpleGrid cols={2} spacing="md">
                                    <Box>
                                        <Text fz={12} c="dimmed" fw={500} mb={6}>
                                            Approval
                                        </Text>
                                        <Badge
                                            variant="light"
                                            color={statusColor(student.extraHours.approval)}
                                        >
                                            {student.extraHours.approval}
                                        </Badge>
                                    </Box>
                                    <Box>
                                        <Text fz={12} c="dimmed" fw={500} mb={6}>
                                            Settlement
                                        </Text>
                                        <Badge
                                            variant="light"
                                            color={statusColor(student.extraHours.settlement)}
                                        >
                                            {student.extraHours.settlement}
                                        </Badge>
                                    </Box>
                                </SimpleGrid>
                            </Box>
                        </SimpleGrid>
                    </>
                )}

                {currentUser?.role === "Administrator" && (
                    <>
                        <Divider my="xl" />
                        <Flex align="center" justify="space-between" gap="md" wrap="wrap">
                            <Box>
                                <Title order={3} fz={18}>
                                    Account Management
                                </Title>
                                <Text fz={13} c="dimmed" mt={4}>
                                    Control this student’s access to the system.
                                </Text>
                            </Box>
                            <Button
                                color={student.isActive ? "red" : "green"}
                                variant="light"
                                onClick={handleToggleStatus}
                                loading={updating}
                            >
                                {student.isActive ? "Deactivate account" : "Activate account"}
                            </Button>
                        </Flex>
                    </>
                )}
            </Paper>

            <Modal
                opened={confirmOpened}
                onClose={() => setConfirmOpened(false)}
                title="Confirm Account Deactivation"
                centered
                radius="lg"
            >
                <Stack gap="md">
                    <Text>
                        Are you sure you want to deactivate this account? The user will no longer be
                        able to log in.
                    </Text>
                    <Group justify="flex-end" mt="md">
                        <Button variant="subtle" onClick={() => setConfirmOpened(false)}>
                            Cancel
                        </Button>
                        <Button color="red" onClick={confirmDeactivation}>
                            Deactivate Account
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={successOpened}
                onClose={() => setSuccessOpened(false)}
                title="Success!"
                centered
                radius="lg"
            >
                <Stack gap="md">
                    <Text>The account status has been updated successfully.</Text>
                </Stack>
            </Modal>
        </Stack>
    );
}

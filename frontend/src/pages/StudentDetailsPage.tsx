import {
    useEffect,
    useState,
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
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { AdvisorHistoryCard } from "../components/AdvisorHistoryCard.tsx";
import { getStudentById, updateAccountStatus, type StudentDetails } from "../api/students.ts";
import { useAuth } from "../context/AuthContext.tsx";

function InfoField({ label, value, icon: Icon }: { label: string; value: string | number | null; icon?: any }) {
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
            setStudent(prev => prev ? { ...prev, isActive: nextStatus } : null);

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
                <Text fz="lg" fw={600}>{error || "Student not found"}</Text>
                <Button variant="outline" leftSection={<IconArrowLeft size={16} />} onClick={() => navigate("/students")}>
                    Back to Directory
                </Button>
            </Stack>
        );
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title={student.fullName}
                subtitle={`Student Profile • ${student.studentId}`}
            />

            <Button
                variant="subtle"
                color="gray"
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate("/students")}
                style={{ width: "fit-content" }}
            >
                Back to Directory
            </Button>

            <Grid>
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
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
                            <InfoField label="Student ID" value={student.studentId} icon={IconUser} />
                            <InfoField label="Student Type" value={student.studentType} />
                            <InfoField label="Major" value={student.major} icon={IconSchool} />
                            <InfoField label="Semester" value={`Sem ${student.currentSemester}`} icon={IconCalendar} />
                        </Stack>
                    </Paper>
                </Grid.Col>

                <Grid.Col span={{ base: 12, md: 8 }}>
                    <Stack gap="lg">
                        <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                            <Title order={4} mb="lg">Academic & Workflow Status</Title>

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
                                        <Text fz={12} c="dimmed" fw={500} mb={4}>
                                            Workflow Status
                                        </Text>
                                        <Flex align="center" gap={8}>
                                            <Badge variant="light" color="brand">
                                                {student.workflowStatus}
                                            </Badge>
                                        </Flex>
                                    </Box>
                                </Grid.Col>
                                <Grid.Col span={6}>
                                    <Box>
                                        <Text fz={12} c="dimmed" fw={500} mb={4}>
                                            Account Status
                                        </Text>
                                        <Flex align="center" gap={8}>
                                            <Badge color={student.isActive ? "green" : "red"} variant="filled">
                                                {student.isActive ? "Active" : "Inactive"}
                                            </Badge>
                                        </Flex>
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
                                        value={student.lastUpdated ? new Date(student.lastUpdated).toLocaleString() : null}
                                    />
                                </Grid.Col>
                            </Grid>
                        </Paper>

                        {currentUser?.role === "Administrator" && (
                            <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                                <Title order={4} mb="lg">Account Management</Title>
                                <Flex align="center" justify="space-between">
                                    <Box>
                                        <Text fz={12} c="dimmed" fw={500} mb={4}>
                                            Current Status
                                        </Text>
                                        <Badge color={student.isActive ? "green" : "red"} variant="filled">
                                            {student.isActive ? "Active" : "Inactive"}
                                        </Badge>
                                    </Box>
                                    <Button
                                        color={student.isActive ? "red" : "green"}
                                        variant="filled"
                                        onClick={handleToggleStatus}
                                        loading={updating}
                                    >
                                        {student.isActive ? "Deactivate Account" : "Activate Account"}
                                    </Button>
                                </Flex>
                            </Paper>
                        )}

                        {student.assignedAdvisor && (
                            <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                                <Title order={4} mb="lg">Assigned Advisor</Title>
                                <Flex align="center" gap="md">
                                    <Box
                                        w={48}
                                        h={48}
                                        style={{
                                            borderRadius: "50%",
                                            background: "var(--mantine-color-gray-1)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        <IconUser size={24} color="var(--mantine-color-dimmed)" />
                                    </Box>
                                    <Box>
                                        <Text fw={600}>{student.assignedAdvisor.fullName}</Text>
                                        <Text fz="sm" c="dimmed">{student.assignedAdvisor.email}</Text>
                                    </Box>
                                </Flex>
                            </Paper>
                                               )}

                        <AdvisorHistoryCard student={student} />

                        {student.advisingReasons && student.advisingReasons.length > 0 && (
                            <Paper radius={24} p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                                <Title order={4} mb="lg">Advising Reasons</Title>
                                <Flex gap="sm" wrap="wrap">
                                    {student.advisingReasons.map((reason, idx) => (
                                        <Badge key={idx} variant="outline" color="gray">
                                            {reason}
                                        </Badge>
                                    ))}
                                </Flex>
                            </Paper>
                        )}
                        <Modal
                opened={confirmOpened}
                onClose={() => setConfirmOpened(false)}
                title="Confirm Account Deactivation"
                centered
                radius={24}
            >
                <Stack gap="md">
                    <Text>
                        Are you sure you want to deactivate this account? The user will no longer be able to log in.
                    </Text>
                    <Group justify="flex-end" mt="xl">
                        <Button variant="subtle" onClick={() => setConfirmOpened(false)}>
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

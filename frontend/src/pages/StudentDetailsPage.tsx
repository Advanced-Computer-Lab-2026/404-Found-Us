import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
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
    LoadingState,
    ErrorState,
} from "../components/ui/index.tsx";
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

function SectionHeading({ children }: { children: string }) {
    return (
        <Text component="h2" fw={700} fz={18} mb="md">
            {children}
        </Text>
    );
}

export function StudentDetailsPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const { user: currentUser } = useAuth();
    const [student, setStudent] = useState<StudentDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const [confirmOpened, setConfirmOpened] = useState(false);
    const [successOpened, setSuccessOpened] = useState(false);

    // Advisors reach this page from their advising-students list.
    const isAdvisor = currentUser?.role === "Advisor";
    const routeState = location.state as { returnTo?: string } | null;
    const backTo = routeState?.returnTo ?? (isAdvisor ? "/advising-students" : "/students");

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
    const profileReturnState = {
        returnTo: `${location.pathname}${location.search}`,
    };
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
                            onClick={() =>
                                navigate(`${studentPath}/academic-history`, {
                                    state: profileReturnState,
                                })
                            }
                        >
                            Academic History
                        </Button>

                        <Button
                            variant="light"
                            color="brand"
                            leftSection={<IconFileText size={18} />}
                            onClick={() =>
                                navigate(`${studentPath}/transcript`, {
                                    state: profileReturnState,
                                })
                            }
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
                                    onClick={() =>
                                        navigate(`${studentPath}/graduation-plan`, {
                                            state: profileReturnState,
                                        })
                                    }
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

            <Panel>
                <Flex align="center" gap="lg" wrap="wrap">
                    <Avatar
                        size={88}
                        color="brand"
                        variant="light"
                        radius="50%"
                        fz={30}
                        fw={600}
                    >
                        {initials}
                    </Avatar>
                    <Box miw={220} style={{ flex: 1 }}>
                        <Text fw={700} fz={24}>{student.fullName}</Text>
                        <Text fz="sm" c="dimmed">{student.email}</Text>
                    </Box>
                    <Grid style={{ flex: 2, minWidth: 420 }}>
                        <Grid.Col span={{ base: 6, sm: 3 }}>
                            <InfoField label="Student ID" value={student.studentId} icon={IconUser} />
                        </Grid.Col>
                        <Grid.Col span={{ base: 6, sm: 3 }}>
                            <InfoField label="Student Type" value={student.studentType} />
                        </Grid.Col>
                        <Grid.Col span={{ base: 6, sm: 3 }}>
                            <InfoField label="Major" value={student.major} icon={IconSchool} />
                        </Grid.Col>
                        <Grid.Col span={{ base: 6, sm: 3 }}>
                            <InfoField label="Semester" value={`Sem ${student.currentSemester}`} icon={IconCalendar} />
                        </Grid.Col>
                    </Grid>
                </Flex>

                <Divider my="xl" />
                <SectionHeading>Academic & Workflow Status</SectionHeading>
                <Grid>
                    <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
                        <InfoField label="Academic Standing" value={student.academicStanding} icon={IconChecklist} />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
                        <Field label="Workflow Status">
                            <Badge variant="light" color={statusColor(student.workflowStatus)}>{student.workflowStatus}</Badge>
                        </Field>
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
                        <Field label="Account Status">
                            <Badge variant="light" color={statusColor(student.isActive ? "Active" : "Inactive")}>
                                {student.isActive ? "Active" : "Inactive"}
                            </Badge>
                        </Field>
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 6 }}>
                        <InfoField label="Blocking Step" value={student.blockingStep} />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 6 }}>
                        <InfoField label="Last Updated" value={student.lastUpdated ? new Date(student.lastUpdated).toLocaleString() : null} />
                    </Grid.Col>
                </Grid>

                {currentUser?.role === "Administrator" && (
                    <>
                        <Divider my="xl" />
                        <SectionHeading>Account Management</SectionHeading>
                        <Flex align="center" justify="space-between" gap="md" wrap="wrap">
                            <Field label="Current Status">
                                <Badge variant="light" color={statusColor(student.isActive ? "Active" : "Inactive")}>
                                    {student.isActive ? "Active" : "Inactive"}
                                </Badge>
                            </Field>
                            <Button color={student.isActive ? "red" : "brand"} variant={student.isActive ? "light" : "filled"} onClick={handleToggleStatus} loading={updating}>
                                {student.isActive ? "Deactivate Account" : "Activate Account"}
                            </Button>
                        </Flex>
                    </>
                )}

                {student.assignedAdvisor && (
                    <>
                        <Divider my="xl" />
                        <SectionHeading>Assigned Advisor</SectionHeading>
                        <Flex align="center" gap="md">
                            <Avatar size={48} color="gray" variant="light" radius="50%"><IconUser size={24} /></Avatar>
                            <Box miw={0}>
                                <Text fw={600}>{student.assignedAdvisor.fullName}</Text>
                                <Text fz="sm" c="dimmed">{student.assignedAdvisor.email}</Text>
                            </Box>
                        </Flex>
                    </>
                )}

                <Divider my="xl" />
                <SectionHeading>Advisor History</SectionHeading>
                {(student.advisorHistory ?? []).length === 0 ? (
                    <Text fz={14} c="dimmed">No previous advisors</Text>
                ) : (
                    <Stack gap={0}>
                        {(student.advisorHistory ?? []).map((entry, index) => (
                            <Box key={`${entry.advisorId}-${index}`}>
                                {index > 0 && <Divider my="md" />}
                                <Flex justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Box>
                                        <Text fz={14} fw={600}>{entry.fullName}</Text>
                                        <Text fz={12} c="dimmed">{entry.email}</Text>
                                    </Box>
                                    <Group gap="sm">
                                        <Text fz={12} c="dimmed">
                                            {new Date(entry.assignedAt).toLocaleDateString()} to {entry.unassignedAt ? new Date(entry.unassignedAt).toLocaleDateString() : "now"}
                                        </Text>
                                        {!entry.unassignedAt && <Badge variant="light" color="brand" size="sm">Current</Badge>}
                                    </Group>
                                </Flex>
                            </Box>
                        ))}
                    </Stack>
                )}

                {student.advisingReasons && student.advisingReasons.length > 0 && (
                    <>
                        <Divider my="xl" />
                        <SectionHeading>Advising Reasons</SectionHeading>
                        <Flex gap="sm" wrap="wrap">
                            {student.advisingReasons.map((reason, idx) => <Badge key={idx} variant="light" color="gray">{reason}</Badge>)}
                        </Flex>
                    </>
                )}

                {isAdvising && (
                    <>
                        <Divider my="xl" />
                        <SectionHeading>Pending Requests</SectionHeading>
                        {pendingRequests.length === 0 ? (
                            <Text fz={14} c="dimmed">No pending requests</Text>
                        ) : (
                            <Stack gap={0}>
                                {pendingRequests.map((request, index) => (
                                    <Box key={request}>
                                        {index > 0 && <Divider my="md" />}
                                        <Flex align="center" justify="space-between" gap="md">
                                            <Text fw={600}>{request}</Text>
                                            <Badge variant="light" color={statusColor("Pending")}>Pending</Badge>
                                        </Flex>
                                    </Box>
                                ))}
                                {student.blockingStep && <Text fz={13} c="dimmed" mt="md">{student.blockingStep}</Text>}
                            </Stack>
                        )}
                    </>
                )}

                {isAdvising && (
                    <>
                        <Divider my="xl" />
                        <SectionHeading>Extra Hours</SectionHeading>
                        <Grid>
                            <Grid.Col span={{ base: 12, sm: 6 }}>
                                <Field label="Approval Status"><Badge variant="light" color={statusColor(student.extraHours.approval)}>{student.extraHours.approval}</Badge></Field>
                            </Grid.Col>
                            <Grid.Col span={{ base: 12, sm: 6 }}>
                                <Field label="Settlement Status"><Badge variant="light" color={statusColor(student.extraHours.settlement)}>{student.extraHours.settlement}</Badge></Field>
                            </Grid.Col>
                        </Grid>
                    </>
                )}
            </Panel>

            <Modal opened={confirmOpened} onClose={() => setConfirmOpened(false)} title="Confirm Account Deactivation">
                <Stack gap="md">
                    <Text>Are you sure you want to deactivate this account? The user will no longer be able to log in.</Text>
                    <Group justify="flex-end" mt="xl">
                        <Button variant="default" onClick={() => setConfirmOpened(false)}>Cancel</Button>
                        <Button color="red" onClick={confirmDeactivation}>Deactivate Account</Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal opened={successOpened} onClose={() => setSuccessOpened(false)} title="Success!">
                <Stack gap="md">
                    <Text>The account status has been updated successfully.</Text>
                </Stack>
            </Modal>
        </PageStack>
    );
}

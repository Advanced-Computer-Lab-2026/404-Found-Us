import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    Center,
    Divider,
    Flex,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
} from "@mantine/core";
import { IconCalendar, IconInfoCircle, IconLock } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { getProfile, type Profile } from "../api/profile.ts";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import heroArcs from "../assets/hero-arcs-light.svg";

const MAJOR_NAMES: Record<string, string> = {
    CS: "Computer Science & Engineering",
    DMET: "Digital Media Engineering & Technology",
};

function initials(fullName: string): string {
    const parts = fullName.trim().split(/\s+/);
    return parts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");
}

function academicStandingColor(standing: string): string {
    return standing === "Probation" ? "red" : "green";
}

const SCHEDULE_STATUS_COLORS: Record<string, string> = {
    "Not Started": "gray",
    Draft: "gray",
    "Ready for Student Review": "brand",
    "Change Request Pending": "orange",
    "Pending Approval": "orange",
    "Awaiting Payment Choice": "orange",
    "Deferred to Next Installment": "orange",
    "Ready to Process": "brand",
    Processed: "green",
    Reopened: "orange",
    "Schedule Assigned": "green",
    "Swap Request Open": "brand",
    "Swap Completed": "green",
    "Swap Withdrawn": "gray",
    "Swap Expired": "red",
};

function scheduleStatusColor(status: string): string {
    return SCHEDULE_STATUS_COLORS[status] ?? "gray";
}

function FieldValue({ label, value }: { label: string; value: string }) {
    return (
        <Box style={{ flex: 1 }}>
            <Text fz={12} c="dimmed" lh={1.35}>
                {label}
            </Text>
            <Text fz={14} fw={500} lh={1.3}>
                {value}
            </Text>
        </Box>
    );
}

export function ProfilePage() {
    const [profile, setProfile] = useState<Profile | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const { logout } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        getProfile()
            .then(setProfile)
            .catch((err) =>
                setError(err instanceof ApiError ? err.message : "Something went wrong"),
            );
    }, []);

    if (error) {
        return <Alert color="red">{error}</Alert>;
    }
    if (!profile) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                <Center style={{ flex: 1 }}>
                    <Loader color="brand" />
                </Center>
            </Stack>
        );
    }

    async function handleChangePassword() {
        if (!profile) return;
        const email = profile.email;
        // Leave the protected layout first: logging out clears the user, and
        // ProtectedRoute would otherwise redirect to /login before we navigate.
        navigate("/forgot-password", { state: { email } });
        await logout();
    }

    const isStudent = profile.studentId != null;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {profile.role === "Advising Student" && <ExtraHoursWalletBanner showWalletLink />}

            <Paper radius="xl" p={40} h={240} pos="relative" style={{ overflow: "hidden" }}>
                <img
                    src={heroArcs}
                    alt=""
                    style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                    }}
                />
                <Flex align="center" gap={24} pos="relative">
                    <Avatar
                        size={96}
                        radius={48}
                        bg="white"
                        style={{ border: "4px solid rgba(255,255,255,0.75)" }}
                    >
                        <Text fz={32} fw={600} c="brand.7">
                            {initials(profile.fullName)}
                        </Text>
                    </Avatar>
                    <Stack gap={8}>
                        <Flex align="center" gap={12}>
                            <Text fz={28} fw={600} lh={1.2}>
                                {profile.fullName}
                            </Text>
                            <Badge variant="white" color="brand" radius="xl">
                                {profile.role}
                            </Badge>
                        </Flex>
                        <Text fz={13} c="gray.6">
                            {profile.email}
                        </Text>
                    </Stack>
                </Flex>
            </Paper>

            <Flex gap={24} align="stretch">
                <Paper
                    radius="xl"
                    p={24}
                    style={{ flex: 1, display: "flex", flexDirection: "column" }}
                >
                    <Stack gap={20} justify="space-between" style={{ flex: 1 }}>
                        <Box>
                            <Text fz={16} fw={600} mb={20}>
                                Academic information
                            </Text>

                            {isStudent ? (
                                <Stack gap={24}>
                                    <Flex gap={24}>
                                        <FieldValue label="Student ID" value={profile.studentId!} />
                                        <FieldValue
                                            label="Student type"
                                            value={`${profile.studentType} student`}
                                        />
                                    </Flex>
                                    <Flex gap={24}>
                                        <FieldValue
                                            label="Major"
                                            value={
                                                MAJOR_NAMES[profile.major ?? ""] ??
                                                profile.major ??
                                                "—"
                                            }
                                        />
                                        <FieldValue
                                            label="Current semester"
                                            value={`Semester ${profile.currentSemester}`}
                                        />
                                    </Flex>
                                    <Flex gap={24}>
                                        <Box style={{ flex: 1 }}>
                                            <Text fz={12} c="dimmed" lh={1.35} mb={6}>
                                                Academic standing
                                            </Text>
                                            <Badge
                                                variant="light"
                                                color={academicStandingColor(
                                                    profile.academicStanding ?? "",
                                                )}
                                                radius="xl"
                                            >
                                                {profile.academicStanding}
                                            </Badge>
                                        </Box>
                                        <FieldValue
                                            label="Assigned advisor"
                                            value={
                                                profile.assignedAdvisor?.fullName ??
                                                "Not yet assigned"
                                            }
                                        />
                                    </Flex>
                                    <Flex gap={24}>
                                        {profile.advisingReasons != null &&
                                        profile.advisingReasons.length > 0 ? (
                                            <FieldValue
                                                label="Advising reason"
                                                value={profile.advisingReasons.join(", ")}
                                            />
                                        ) : (
                                            <Box style={{ flex: 1 }} />
                                        )}
                                        <Box style={{ flex: 1 }}>
                                            <Text fz={12} c="dimmed" lh={1.35} mb={6}>
                                                Schedule status
                                            </Text>
                                            <Badge
                                                variant="light"
                                                color={scheduleStatusColor(
                                                    profile.scheduleStatus ?? "",
                                                )}
                                                radius="xl"
                                            >
                                                {profile.scheduleStatus}
                                            </Badge>
                                        </Box>
                                    </Flex>
                                </Stack>
                            ) : (
                                <Text c="dimmed" fz={14}>
                                    No academic information applies to this role.
                                </Text>
                            )}
                        </Box>

                        <Flex
                            gap={10}
                            p={16}
                            bg="var(--mantine-color-brand-light)"
                            style={{ borderRadius: 16 }}
                        >
                            <IconInfoCircle
                                size={20}
                                color="var(--mantine-color-brand-light-color)"
                            />
                            <Text fz={12} c="gray.6" lh={1.35}>
                                Profile details come from the university records. Only you can see
                                this page. Contact the administrator to correct anything.
                            </Text>
                        </Flex>
                    </Stack>
                </Paper>

                <Stack gap={24} w={340}>
                    <Paper radius="xl" p={24}>
                        <Stack gap={20}>
                            <Text fz={16} fw={600}>
                                Account
                            </Text>
                            <Flex justify="space-between">
                                <Text fz={13} c="dimmed">
                                    Role
                                </Text>
                                <Text fz={13} fw={500}>
                                    {profile.role}
                                </Text>
                            </Flex>
                            <Flex justify="space-between" align="center">
                                <Text fz={13} c="dimmed">
                                    Account status
                                </Text>
                                <Badge
                                    variant="light"
                                    color={profile.isActive ? "green" : "red"}
                                    radius="xl"
                                >
                                    {profile.isActive ? "Active" : "Inactive"}
                                </Badge>
                            </Flex>
                            <Button
                                variant="default"
                                leftSection={<IconLock size={18} />}
                                onClick={() => setConfirmOpen(true)}
                                fullWidth
                            >
                                Change password
                            </Button>
                        </Stack>
                    </Paper>

                    <Paper radius="xl" p={24} style={{ flex: 1 }}>
                        <Stack gap={16}>
                            <Text fz={16} fw={600}>
                                Calendar sync
                            </Text>
                            <Text fz={12} c="gray.6" lh={1.35}>
                                Sync your processed schedule to your own calendar. We never see or
                                store your calendar password.
                            </Text>
                            <Divider />
                            <Flex align="center" gap={12}>
                                <Box
                                    bg="gray.0"
                                    w={40}
                                    h={40}
                                    style={{
                                        borderRadius: 12,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <IconCalendar size={20} />
                                </Box>
                                <Box style={{ flex: 1 }}>
                                    <Text fz={14} fw={500} lh={1.3}>
                                        Google Calendar
                                    </Text>
                                    <Text fz={12} c="dimmed" lh={1.35}>
                                        {isStudent
                                            ? "Connect and manage your calendar"
                                            : "Available to students"}
                                    </Text>
                                </Box>
                                <Button
                                    variant="default"
                                    size="xs"
                                    disabled={!isStudent}
                                    onClick={() => navigate("/calendar-integration")}
                                >
                                    Manage
                                </Button>
                            </Flex>
                        </Stack>
                    </Paper>
                </Stack>
            </Flex>

            <Modal
                opened={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title="Change password"
                radius="lg"
                centered
            >
                <Stack gap={16}>
                    <Text fz={14}>
                        Changing your password will log you out. You will be taken to the password
                        reset page, where a 6-digit code will be sent to {profile.email}.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setConfirmOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={() => void handleChangePassword()}>
                            Log out and continue
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}

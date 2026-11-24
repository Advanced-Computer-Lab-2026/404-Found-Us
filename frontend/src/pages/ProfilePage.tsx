import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Avatar,
    Badge,
    CopyButton,
    Group,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Tooltip,
    Button,
    Modal,
} from "@mantine/core";
import { IconCheck, IconCopy, IconMail, IconLock } from "@tabler/icons-react";
import { DailyBoostCard } from "../components/DailyBoostCard.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { getProfile, getProfileSummary, type Profile } from "../api/profile.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatGpa, formatOptionalNumber, initials } from "../utils/format.ts";

const MAJOR_NAMES: Record<string, string> = {
    CS: "Computer Science & Engineering",
    DMET: "Digital Media Engineering & Technology",
};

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
        <Paper p={24} h="100%">
            <Group justify="space-between" mb={16}>
                <Text component="h2" fz="md" fw={600}>
                    {title}
                </Text>
                {action}
            </Group>
            {children}
        </Paper>
    );
}

function Detail({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <Stack gap={2} align="flex-start">
            <Text fz="xs" c="dimmed">
                {label}
            </Text>
            {typeof children === "string" || children == null ? (
                <Text fz="sm" fw={600}>
                    {children ?? "—"}
                </Text>
            ) : (
                children
            )}
            {hint && (
                <Text fz="xs" c="dimmed">
                    {hint}
                </Text>
            )}
        </Stack>
    );
}

/** Req 4: the account, and a student's academic details. */
function StudentDetails({
    profile,
    gpa,
    completedHours,
}: {
    profile: Profile;
    gpa?: number;
    completedHours?: number;
}) {
    const advising = profile.role === "Advising Student";
    return (
        <Section title="Academic information">
            <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={24} verticalSpacing={20}>
                <Detail label="Student ID">{profile.studentId}</Detail>
                <Detail label="Student type">{profile.studentType}</Detail>
                <Detail label="Major">{MAJOR_NAMES[profile.major ?? ""] ?? profile.major}</Detail>
                <Detail label="Current semester">
                    {profile.currentSemester ? `Semester ${profile.currentSemester}` : undefined}
                </Detail>
                <Detail label="Academic standing">
                    <StatusBadge status={profile.academicStanding ?? "—"} />
                </Detail>
                <Detail label="Schedule status">
                    <StatusBadge status={profile.scheduleStatus ?? "Not Started"} />
                </Detail>
                <Detail label="GPA" hint="Lower is better; probation starts at 3.70">
                    {formatGpa(gpa)}
                </Detail>
                <Detail label="Completed hours">{formatOptionalNumber(completedHours)}</Detail>
                {advising && (
                    <Detail label="Assigned advisor" hint={profile.assignedAdvisor?.email}>
                        {profile.assignedAdvisor?.fullName ?? "Not yet assigned"}
                    </Detail>
                )}
                {advising && Boolean(profile.advisingReasons?.length) && (
                    <Detail label="Advising reasons">{profile.advisingReasons!.join(", ")}</Detail>
                )}
            </SimpleGrid>
        </Section>
    );
}

export function ProfilePage() {
    const navigate = useNavigate();
    const {
        data: profile,
        error,
        reload,
    } = useLoad(getProfile, "", {
        fallback: "We couldn't load your profile. Please try again.",
    });
    const { data: summary } = useLoad(getProfileSummary);
    const [confirmOpen, setConfirmOpen] = useState(false);

    // The reset page signs the user out once it is open. Signing out first would
    // send them to the login page while the reset page is still downloading.
    function handleChangePassword() {
        if (!profile) return;
        navigate("/forgot-password", { state: { email: profile.email, signOut: true } });
    }

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (!profile) return <LoadingState label="Loading profile" />;

    const isStudent = profile.studentId != null;

    return (
        <Stack gap={24}>
            <Paper p={24} className="profile-hero">
                <Group gap={16} wrap="nowrap">
                    <Avatar size={64} radius="xl" color="brand" aria-hidden>
                        {initials(profile.fullName)}
                    </Avatar>
                    <Stack gap={4}>
                        <Group gap={12}>
                            <Text component="h2" fz="xxl" fw={700} lh={1.2}>
                                {profile.fullName}
                            </Text>
                            <Badge size="lg">{profile.role}</Badge>
                            {!profile.isActive && <StatusBadge status="Inactive" size="lg" />}
                        </Group>
                        <Group gap={6}>
                            <IconMail size={16} aria-hidden />
                            <Text fz="sm" c="dimmed">
                                {profile.email}
                            </Text>
                            <CopyButton value={profile.email}>
                                {({ copied, copy }) => (
                                    <Tooltip label={copied ? "Copied" : "Copy email"}>
                                        <ActionIcon
                                            aria-label="Copy university email"
                                            variant="subtle"
                                            size="sm"
                                            onClick={copy}
                                        >
                                            {copied ? (
                                                <IconCheck size={15} />
                                            ) : (
                                                <IconCopy size={15} />
                                            )}
                                        </ActionIcon>
                                    </Tooltip>
                                )}
                            </CopyButton>
                        </Group>
                    </Stack>
                </Group>
            </Paper>

            {isStudent && (
                <>
                    <StudentDetails
                        profile={profile}
                        gpa={summary?.student?.gpa}
                        completedHours={summary?.student?.completedHours}
                    />
                    <DailyBoostCard profile={profile} summary={summary} />
                </>
            )}

            {/* Students reset their password from the login page instead. */}
            {!isStudent && (
                <Section
                    title="Password"
                    action={
                        <Button
                            variant="default"
                            leftSection={<IconLock size={16} />}
                            onClick={() => setConfirmOpen(true)}
                        >
                            Change password
                        </Button>
                    }
                >
                    <Text fz="sm" c="dimmed">
                        Changing it needs a code sent to your university email.
                    </Text>
                </Section>
            )}

            <Modal
                opened={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title="Change password"
            >
                <Stack gap="md">
                    <Text size="sm">
                        You’ll be signed out and taken to password reset. A 6-digit code will be
                        sent to {profile.email}.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setConfirmOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={handleChangePassword}>
                            Log out and continue
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}

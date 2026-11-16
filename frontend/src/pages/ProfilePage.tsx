import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    Center,
    CopyButton,
    Divider,
    Grid,
    Group,
    Modal,
    Paper,
    Progress,
    Skeleton,
    Stack,
    Text,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconBell,
    IconBook,
    IconBriefcase,
    IconBuildingCommunity,
    IconCheck,
    IconCircleCheck,
    IconCoin,
    IconCopy,
    IconExternalLink,
    IconCalendar,
    IconChevronRight,
    IconLock,
    IconMail,
    IconRefresh,
    IconSchool,
    IconShieldCheck,
    IconUsers,
    IconArrowsLeftRight,
    IconUserCheck,
} from "@tabler/icons-react";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { DailyBoostCard } from "../components/DailyBoostCard.tsx";
import {
    getProfile,
    getProfileSummary,
    type Profile,
    type ProfileSummary,
} from "../api/profile.ts";
import { markNotificationRead } from "../api/notifications.ts";
import { getMySchedule, type WeeklySchedule } from "../api/schedules.ts";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";

const MAJOR_NAMES: Record<string, string> = {
    CS: "Computer Science & Engineering",
    DMET: "Digital Media Engineering & Technology",
};
const RECENT_ACTIVITY_LIMIT = 4;
const initials = (name: string) =>
    name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("");
function relativeTime(date: string) {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
    if (seconds < 60) return "Just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
}
function SectionCard({
    title,
    icon,
    action,
    children,
    className,
}: {
    title: string;
    icon: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <Paper
            withBorder
            radius="lg"
            p={{ base: "md", sm: "xl" }}
            className={`profile-section ${className ?? ""}`}
        >
            <Group justify="space-between" mb="lg" wrap="nowrap" className="profile-section-header">
                <Group gap="sm">
                    <ThemeIcon variant="light" color="brand" size={38} radius="md">
                        {icon}
                    </ThemeIcon>
                    <Text component="h2" fw={650} fz={19}>
                        {title}
                    </Text>
                </Group>
                {action}
            </Group>
            {children}
        </Paper>
    );
}
function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Stack gap={5}>
            <Text size="xs" c="dimmed" fw={700} tt="uppercase" lts={0.7}>
                {label}
            </Text>
            {children}
        </Stack>
    );
}
function StatusBadge({ children, color = "green" }: { children: ReactNode; color?: string }) {
    return (
        <Badge
            variant="light"
            color={color}
            radius="xl"
            size="lg"
            leftSection={
                color === "green" ? <IconCircleCheck size={13} /> : <IconAlertCircle size={13} />
            }
        >
            {children}
        </Badge>
    );
}

const ROLE_CONTEXT: Record<string, string> = {
    "Normal Student": "Your academic progress, schedule, and university activity in one place.",
    "Advising Student": "Your academic progress and advising support, connected in one workspace.",
    Advisor: "Your advising caseload, student activity, and follow-up work at a glance.",
    Coordinator: "A concise view of advising operations and work requiring coordination.",
    Administrator: "Your university operations, account activity, and system access overview.",
};
function ScheduleWeekPreview({
    schedule,
    loading,
    unavailable,
    onRetry,
}: {
    schedule: WeeklySchedule | null;
    loading: boolean;
    unavailable: boolean;
    onRetry: () => void;
}) {
    if (loading) {
        return (
            <Box
                className="schedule-week-preview"
                role="status"
                aria-live="polite"
                aria-label="Loading weekly schedule"
            >
                {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} height={78} radius="md" />
                ))}
            </Box>
        );
    }

    if (unavailable) {
        return (
            <Center py="lg">
                <Stack align="center" gap="sm">
                    <ThemeIcon size={42} radius="xl" variant="light" color="orange">
                        <IconAlertCircle size={20} />
                    </ThemeIcon>
                    <Box ta="center">
                        <Text size="sm" fw={700}>
                            Schedule unavailable
                        </Text>
                        <Text size="sm" c="dimmed" mt={2}>
                            We couldn’t load today’s classes.
                        </Text>
                    </Box>
                    <Button
                        variant="subtle"
                        size="compact-sm"
                        leftSection={<IconRefresh size={14} />}
                        onClick={onRetry}
                    >
                        Try again
                    </Button>
                </Stack>
            </Center>
        );
    }

    const today = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date());
    const meetings = (schedule?.meetings ?? [])
        .filter((meeting) => meeting.day.toLowerCase() === today.toLowerCase())
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

    if (!meetings.length) {
        return (
            <Center py="lg">
                <Stack align="center" gap={4}>
                    <Text size="sm" fw={700}>
                        {today}
                    </Text>
                    <Text size="sm" c="dimmed">
                        No scheduled slots today.
                    </Text>
                </Stack>
            </Center>
        );
    }

    return (
        <Box className="schedule-today-preview">
            <Group justify="space-between" mb="sm">
                <Box>
                    <Text size="xs" c="dimmed" fw={700} tt="uppercase" lts={0.6}>
                        Today
                    </Text>
                    <Text fw={700}>{today}</Text>
                </Box>
                <Badge variant="light" radius="xl">
                    {meetings.length} {meetings.length === 1 ? "slot" : "slots"}
                </Badge>
            </Group>
            <Box className="schedule-today-slots">
                {meetings.map((meeting) => (
                    <Box
                        key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.startTime}`}
                        className="schedule-today-slot"
                    >
                        <Text size="sm" fw={700} lineClamp={1}>
                            {meeting.courseCode}
                        </Text>
                        <Text size="xs" c="dimmed">
                            {meeting.startTime}–{meeting.endTime}
                        </Text>
                        <Text size="xs" c="dimmed" lineClamp={1}>
                            {meeting.location}
                        </Text>
                    </Box>
                ))}
            </Box>
        </Box>
    );
}
function StatCard({
    icon,
    label,
    value,
    color = "brand",
    context,
    progress,
    bottom,
    onClick,
}: {
    icon: ReactNode;
    label: string;
    value: string | number;
    color?: string;
    context: string;
    progress?: number;
    bottom: ReactNode;
    onClick?: () => void;
}) {
    return (
        <Box
            p={{ base: "md", sm: "lg" }}
            className="profile-stat"
            component={onClick ? "button" : "div"}
            onClick={onClick}
            style={{
                height: "100%",
                textAlign: "left",
                width: "100%",
                ...(onClick ? { cursor: "pointer" } : {}),
            }}
        >
            <Group justify="space-between" align="flex-start">
                <ThemeIcon variant="light" color={color} radius="md" size={40}>
                    {icon}
                </ThemeIcon>
                <Text fz={12} c="dimmed" fw={600}>
                    {label}
                </Text>
            </Group>
            <Text fz={28} fw={700} mt={16} lh={1}>
                {value}
            </Text>
            <Text size="xs" c="dimmed" mt={7}>
                {context}
            </Text>
            <Box className="profile-stat-bottom">
                {progress !== undefined ? (
                    <>
                        <Progress
                            value={progress}
                            size={8}
                            radius="xl"
                            color={color}
                            mt="md"
                            aria-label={`${label} progress`}
                        />
                        <Text size="xs" c="dimmed" mt={6}>
                            {bottom}
                        </Text>
                    </>
                ) : (
                    bottom
                )}
            </Box>
        </Box>
    );
}
function ProfileSkeleton() {
    return (
        <Stack gap="lg" role="status" aria-live="polite" aria-label="Loading profile">
            <Skeleton height={238} radius="lg" />
            <Skeleton height={190} radius="lg" />
            <Grid>
                <Grid.Col span={{ base: 12, md: 7 }}>
                    <Skeleton height={310} radius="lg" />
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 5 }}>
                    <Skeleton height={310} radius="lg" />
                </Grid.Col>
            </Grid>
        </Stack>
    );
}

function SecurityCard({ onChangePassword }: { onChangePassword: () => void }) {
    return (
        <SectionCard
            title="Security"
            icon={<IconShieldCheck size={20} />}
            className="profile-security"
        >
            <Stack gap="md">
                <Group align="flex-start" wrap="nowrap">
                    <ThemeIcon variant="light" color="green" radius="md" size={40}>
                        <IconLock size={20} />
                    </ThemeIcon>
                    <Box>
                        <Text fw={650}>Password protected</Text>
                        <Text size="sm" c="dimmed" mt={3}>
                            Resetting your password requires a verification code sent to your
                            university email.
                        </Text>
                    </Box>
                </Group>
                <Divider />
                <Button
                    variant="default"
                    fullWidth
                    leftSection={<IconLock size={16} />}
                    onClick={onChangePassword}
                >
                    Change password
                </Button>
            </Stack>
        </SectionCard>
    );
}

export function ProfilePage() {
    const [profile, setProfile] = useState<Profile | null>(null);
    const [summary, setSummary] = useState<ProfileSummary | null>(null);
    const [summaryLoading, setSummaryLoading] = useState(true);
    const [weeklySchedule, setWeeklySchedule] = useState<WeeklySchedule | null>(null);
    const [scheduleLoading, setScheduleLoading] = useState(false);
    const [scheduleUnavailable, setScheduleUnavailable] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isRetrying, setIsRetrying] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const { logout } = useAuth();
    const navigate = useNavigate();
    const loadSummary = useCallback(async () => {
        setSummaryLoading(true);
        try {
            setSummary(await getProfileSummary());
        } catch {
            setSummary(null);
        } finally {
            setSummaryLoading(false);
        }
    }, []);
    const loadSchedule = useCallback(async () => {
        setScheduleLoading(true);
        setScheduleUnavailable(false);
        try {
            setWeeklySchedule(await getMySchedule());
        } catch {
            setWeeklySchedule(null);
            setScheduleUnavailable(true);
        } finally {
            setScheduleLoading(false);
        }
    }, []);
    const loadProfile = useCallback(
        async (retrying = false) => {
            setIsRetrying(retrying);
            setError(null);
            try {
                const next = await getProfile();
                setProfile(next);
                void loadSummary();
                if (next.studentId) {
                    void loadSchedule();
                }
            } catch (err) {
                setError(
                    err instanceof ApiError
                        ? err.message
                        : "We couldn't load your profile. Please try again.",
                );
            } finally {
                setIsRetrying(false);
            }
        },
        [loadSchedule, loadSummary],
    );
    useEffect(() => {
        // Initial profile hydration synchronizes this view with the profile API.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadProfile();
    }, [loadProfile]);
    async function handleChangePassword() {
        if (!profile) return;
        navigate("/forgot-password", { state: { email: profile.email } });
        await logout();
    }
    async function markAllRead() {
        if (!summary) return;
        const unread = summary.recentNotifications.filter((item) => !item.isRead);
        setSummary({
            ...summary,
            unreadNotifications: 0,
            recentNotifications: summary.recentNotifications.map((item) => ({
                ...item,
                isRead: true,
            })),
        });
        await Promise.all(
            unread.map((item) => markNotificationRead(item.id).catch(() => undefined)),
        );
    }
    if (error)
        return (
            <Center style={{ flex: 1 }}>
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    title="Profile unavailable"
                    color="red"
                    maw={520}
                >
                    <Stack gap="md">
                        <Text size="sm">{error}</Text>
                        <Box>
                            <Button
                                variant="light"
                                color="red"
                                leftSection={<IconRefresh size={16} />}
                                loading={isRetrying}
                                onClick={() => void loadProfile(true)}
                            >
                                Try again
                            </Button>
                        </Box>
                    </Stack>
                </Alert>
            </Center>
        );
    if (!profile) return <ProfileSkeleton />;
    const isStudent = profile.studentId != null,
        isAdvisingStudent = profile.role === "Advising Student",
        major = MAJOR_NAMES[profile.major ?? ""] ?? profile.major,
        student = summary?.student,
        standingColor = profile.academicStanding === "Probation" ? "red" : "green";
    const overviewItemCount = isStudent
        ? 4
        : profile.role === "Advisor"
          ? 3
          : profile.role === "Coordinator" || profile.role === "Administrator"
            ? 4
            : 1;
    const primaryAction = isStudent
        ? { label: "Open today's schedule", path: "/schedule", icon: <IconCalendar size={17} /> }
        : profile.role === "Advisor"
          ? {
                label: "Review advising students",
                path: "/advising-students",
                icon: <IconUsers size={17} />,
            }
          : profile.role === "Coordinator"
            ? {
                  label: summary?.operations?.unassignedStudents
                      ? "Review student assignments"
                      : "Open pending work",
                  path: summary?.operations?.unassignedStudents
                      ? "/advisor-assignments"
                      : "/pending-work",
                  icon: <IconUserCheck size={17} />,
              }
            : profile.role === "Administrator"
              ? {
                    label: "Manage university users",
                    path: "/user-management",
                    icon: <IconUsers size={17} />,
                }
              : {
                    label: "Review notifications",
                    path: "/notifications",
                    icon: <IconBell size={17} />,
                };
    return (
        <Stack gap="xl" w="100%" style={{ flex: 1 }} className="profile-dashboard">
            {isAdvisingStudent && <ExtraHoursWalletBanner showWalletLink />}
            {!profile.isActive && (
                <Alert
                    color="red"
                    radius="lg"
                    icon={<IconAlertCircle size={19} />}
                    title="Account inactive"
                >
                    Your account is currently inactive. Some university services may be unavailable;
                    contact the administration if you believe this is an error.
                </Alert>
            )}
            {profile.academicStanding === "Probation" && (
                <Alert
                    color="orange"
                    radius="lg"
                    icon={<IconAlertCircle size={19} />}
                    title="Academic attention recommended"
                >
                    Your academic standing is currently probation. Review your progress and connect
                    with your advisor for the next steps.
                </Alert>
            )}
            <Paper withBorder radius="lg" p={{ base: "md", sm: "xl" }} className="profile-hero">
                <Grid align="stretch" gap={{ base: "lg", md: "xl" }}>
                    <Grid.Col span={{ base: 12, md: 8 }}>
                        <Group
                            gap="lg"
                            align="center"
                            wrap="nowrap"
                            className="profile-hero-identity"
                        >
                            <Box className="profile-avatar-wrap">
                                <Avatar
                                    size={76}
                                    radius="xl"
                                    color="brand"
                                    className="profile-avatar"
                                    aria-label={`${profile.fullName}'s initials`}
                                >
                                    <Text fz={26} fw={700}>
                                        {initials(profile.fullName)}
                                    </Text>
                                </Avatar>
                                <Tooltip label={profile.isActive ? "Active" : "Inactive"}>
                                    <Box
                                        className={`profile-status-dot ${profile.isActive ? "is-active" : "is-inactive"}`}
                                    />
                                </Tooltip>
                            </Box>
                            <Stack gap={7} className="profile-identity" style={{ minWidth: 0 }}>
                                <Group gap="xs">
                                    <Badge variant="light" color="brand" radius="xl">
                                        {profile.role}
                                    </Badge>
                                    <StatusBadge color={profile.isActive ? "green" : "red"}>
                                        {profile.isActive ? "Active account" : "Inactive account"}
                                    </StatusBadge>
                                </Group>
                                <Text component="h2" fz={{ base: 27, sm: 34 }} fw={700} lh={1.15}>
                                    {profile.fullName}
                                </Text>
                                <Group gap={6} wrap="nowrap" className="profile-email-row">
                                    <IconMail size={16} aria-hidden="true" />
                                    <Text size="sm" c="dimmed" truncate>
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
                                <Text size="sm" c="dimmed" maw={620} lh={1.55}>
                                    {ROLE_CONTEXT[profile.role] ??
                                        "Your university profile, activity, and account access in one place."}
                                </Text>
                            </Stack>
                        </Group>
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, md: 4 }}>
                        <Stack justify="space-between" gap="lg" className="profile-next-step">
                            <Box>
                                <Text fw={700}>Continue your work</Text>
                                <Text size="sm" c="dimmed" mt={4} lh={1.5}>
                                    {isStudent
                                        ? "See today’s classes and stay on top of your academic day."
                                        : "Open the area most relevant to your responsibilities today."}
                                </Text>
                            </Box>
                            <Button
                                rightSection={<IconChevronRight size={16} />}
                                leftSection={primaryAction.icon}
                                onClick={() => navigate(primaryAction.path)}
                            >
                                {primaryAction.label}
                            </Button>
                        </Stack>
                    </Grid.Col>
                </Grid>
            </Paper>
            <Paper withBorder radius="lg" className="profile-overview">
                <Group
                    justify="space-between"
                    align="flex-end"
                    p={{ base: "md", sm: "xl" }}
                    pb={{ base: "sm", sm: "md" }}
                >
                    <Box>
                        <Text component="h2" fw={700} fz={21}>
                            {isStudent ? "Academic overview" : "Operational overview"}
                        </Text>
                        <Text size="sm" c="dimmed" mt={3}>
                            {isStudent
                                ? "Your progress, account activity, and available university credit."
                                : "The responsibilities and activity connected to your role."}
                        </Text>
                    </Box>
                    <Text size="xs" c="dimmed" className="profile-overview-context">
                        Current portal snapshot
                    </Text>
                </Group>
                {summaryLoading ? (
                    <Grid
                        gap={0}
                        className={`profile-stats-grid ${profile.role === "Advisor" ? "is-advisor" : ""}`}
                        role="status"
                        aria-live="polite"
                        aria-label="Loading profile overview"
                    >
                        {Array.from({ length: overviewItemCount }, (_, index) => (
                            <Grid.Col
                                key={index}
                                span={{
                                    base: 12,
                                    xs: overviewItemCount === 4 ? 6 : 12,
                                    md:
                                        overviewItemCount === 4
                                            ? 3
                                            : overviewItemCount === 3
                                              ? 4
                                              : 12,
                                }}
                            >
                                <Box p={{ base: "md", sm: "lg" }}>
                                    <Skeleton height={128} radius="md" />
                                </Box>
                            </Grid.Col>
                        ))}
                    </Grid>
                ) : summary ? (
                    <Grid
                        gap={0}
                        className={`profile-stats-grid ${profile.role === "Advisor" ? "is-advisor" : ""}`}
                    >
                        {/* Advisors have 3 cards (4 columns each); students and coordinators have 4 (3 each). */}
                        <Grid.Col
                            span={{
                                base: 12,
                                xs: summary.advisor || (!summary.operations && !student) ? 12 : 6,
                                md: summary.advisor ? 4 : summary.operations || student ? 3 : 12,
                            }}
                        >
                            <StatCard
                                icon={<IconBell size={20} />}
                                label="Notifications"
                                value={summary.unreadNotifications}
                                context={
                                    summary.unreadNotifications
                                        ? "Unread messages"
                                        : "You're all caught up"
                                }
                                color={summary.unreadNotifications ? "orange" : "green"}
                                onClick={() => navigate("/notifications")}
                                bottom={
                                    <Text size="xs" c="brand.7" fw={700}>
                                        View all notifications
                                    </Text>
                                }
                            />
                        </Grid.Col>
                        {student && (
                            <>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconBook size={20} />}
                                        label="Current GPA"
                                        value={student.gpa?.toFixed(2) ?? "—"}
                                        context="out of 4.0"
                                        progress={student.gpa ? student.gpa * 25 : 0}
                                        bottom={`${student.gpa?.toFixed(2) ?? "0.00"} / 4.0`}
                                    />
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconSchool size={20} />}
                                        label="Completed hours"
                                        value={student.completedHours ?? 0}
                                        context="toward your degree"
                                        progress={Math.min(
                                            100,
                                            ((student.completedHours ?? 0) / 140) * 100,
                                        )}
                                        color="green"
                                        bottom={`${student.completedHours ?? 0} / 140 hrs`}
                                    />
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconCoin size={20} />}
                                        label="Wallet balance"
                                        value={`${(student.walletBalance ?? 0).toLocaleString()} EGP`}
                                        context="Available credit"
                                        color="orange"
                                        onClick={() => navigate("/wallet")}
                                        bottom={
                                            <Text size="xs" c="brand.7" fw={700}>
                                                View wallet
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                            </>
                        )}
                        {summary.advisor && (
                            <>
                                <Grid.Col span={{ base: 12, xs: 12, md: 4 }}>
                                    <StatCard
                                        icon={<IconUsers size={20} />}
                                        label="Assigned students"
                                        value={summary.advisor.assignedStudents}
                                        context="Active advising caseload"
                                        onClick={() => navigate("/advising-students")}
                                        bottom={
                                            <Text size="xs" c="brand.7" fw={700}>
                                                Review advising students
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, xs: 12, md: 4 }}>
                                    <StatCard
                                        icon={<IconBriefcase size={20} />}
                                        label="Advising membership"
                                        value={
                                            summary.advisor.inAdvisingSystem ? "Active" : "Inactive"
                                        }
                                        context="Advising system access"
                                        color={summary.advisor.inAdvisingSystem ? "green" : "gray"}
                                        bottom={
                                            <Text size="xs" c="dimmed">
                                                System access status
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                            </>
                        )}
                        {summary.operations && (
                            <>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconUsers size={20} />}
                                        label="Active advisors"
                                        value={summary.operations.activeAdvisors}
                                        context="In the advising system"
                                        bottom={
                                            <Text size="xs" c="dimmed">
                                                Current term
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconBuildingCommunity size={20} />}
                                        label="Advising students"
                                        value={summary.operations.advisingStudents}
                                        context="Currently supported"
                                        color="green"
                                        bottom={
                                            <Text size="xs" c="dimmed">
                                                Currently supported
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, xs: 6, md: 3 }}>
                                    <StatCard
                                        icon={<IconAlertCircle size={20} />}
                                        label="Unassigned students"
                                        value={summary.operations.unassignedStudents}
                                        context="Require an assignment"
                                        color={
                                            summary.operations.unassignedStudents
                                                ? "orange"
                                                : "green"
                                        }
                                        onClick={
                                            profile.role === "Coordinator"
                                                ? () => navigate("/advisor-assignments")
                                                : undefined
                                        }
                                        bottom={
                                            <Text
                                                size="xs"
                                                c={
                                                    profile.role === "Coordinator"
                                                        ? "brand.7"
                                                        : "dimmed"
                                                }
                                                fw={
                                                    profile.role === "Coordinator" ? 700 : undefined
                                                }
                                            >
                                                {profile.role === "Coordinator"
                                                    ? "Review assignments"
                                                    : "Needs attention"}
                                            </Text>
                                        }
                                    />
                                </Grid.Col>
                            </>
                        )}
                    </Grid>
                ) : (
                    <Center py="xl" px="md">
                        <Stack align="center" gap="sm" ta="center">
                            <ThemeIcon variant="light" color="orange" radius="xl" size={42}>
                                <IconAlertCircle size={20} />
                            </ThemeIcon>
                            <Box>
                                <Text fw={700}>Overview unavailable</Text>
                                <Text size="sm" c="dimmed" mt={2}>
                                    Your profile is available, but this snapshot could not be
                                    loaded.
                                </Text>
                            </Box>
                            <Button
                                variant="subtle"
                                size="compact-sm"
                                leftSection={<IconRefresh size={14} />}
                                onClick={() => void loadSummary()}
                            >
                                Try again
                            </Button>
                        </Stack>
                    </Center>
                )}
            </Paper>
            <Grid gap={{ base: "md", sm: "xl" }} className="profile-lower-grid">
                {/* The left column only has student cards, so staff skip it. */}
                {isStudent && (
                    <Grid.Col span={{ base: 12, md: 7 }} className="profile-grid-column">
                        <Stack gap="xl" className="profile-column">
                            {isStudent && (
                                <SectionCard
                                    title="Academic information"
                                    icon={<IconSchool size={20} />}
                                    className="profile-academic"
                                >
                                    <Grid gap="lg" mb="md">
                                        <Grid.Col span={{ base: 12, xs: 6 }}>
                                            <Detail label="Student type">
                                                <Text fw={600}>{profile.studentType ?? "—"}</Text>
                                            </Detail>
                                        </Grid.Col>
                                        <Grid.Col span={{ base: 12, xs: 6 }}>
                                            <Detail label="Major">
                                                <Text fw={600}>{major ?? "—"}</Text>
                                            </Detail>
                                        </Grid.Col>
                                        <Grid.Col span={{ base: 12, xs: 6 }}>
                                            <Detail label="Current semester">
                                                <Text fw={600}>
                                                    Semester {profile.currentSemester ?? "—"}
                                                </Text>
                                            </Detail>
                                        </Grid.Col>
                                        <Grid.Col span={{ base: 12, xs: 6 }}>
                                            <Detail label="Academic standing">
                                                <StatusBadge color={standingColor}>
                                                    {profile.academicStanding ?? "—"}
                                                </StatusBadge>
                                            </Detail>
                                        </Grid.Col>
                                        {isAdvisingStudent && (
                                            <Grid.Col span={{ base: 12, xs: 6 }}>
                                                <Detail label="Assigned advisor">
                                                    <Text fw={600}>
                                                        {profile.assignedAdvisor?.fullName ??
                                                            "Not yet assigned"}
                                                    </Text>
                                                    {profile.assignedAdvisor && (
                                                        <Button
                                                            component="a"
                                                            href={`mailto:${profile.assignedAdvisor.email}`}
                                                            variant="subtle"
                                                            size="compact-sm"
                                                            leftSection={<IconMail size={14} />}
                                                            className="profile-inline-action"
                                                        >
                                                            Contact advisor
                                                        </Button>
                                                    )}
                                                    {!profile.assignedAdvisor && (
                                                        <Text size="xs" c="orange.8" fw={600}>
                                                            Assignment is pending. Check My advisor
                                                            for updates.
                                                        </Text>
                                                    )}
                                                </Detail>
                                            </Grid.Col>
                                        )}
                                        {isAdvisingStudent && profile.advisingReasons?.length ? (
                                            <Grid.Col span={12}>
                                                <Detail label="Advising reasons">
                                                    <Text fw={500}>
                                                        {profile.advisingReasons.join(", ")}
                                                    </Text>
                                                </Detail>
                                            </Grid.Col>
                                        ) : null}
                                    </Grid>
                                    <Box className="semester-progress">
                                        <Group justify="space-between" mb={6}>
                                            <Text size="xs" c="dimmed">
                                                Semester {profile.currentSemester ?? "—"} of 10
                                            </Text>
                                            <Text size="xs" c="dimmed">
                                                {Math.min(
                                                    100,
                                                    ((profile.currentSemester ?? 0) / 10) * 100,
                                                )}
                                                %
                                            </Text>
                                        </Group>
                                        <Progress
                                            value={Math.min(
                                                100,
                                                ((profile.currentSemester ?? 0) / 10) * 100,
                                            )}
                                            size={8}
                                            radius="xl"
                                            aria-label="Semester progress"
                                        />
                                    </Box>
                                </SectionCard>
                            )}
                            {isStudent && (
                                <DailyBoostCard
                                    profile={profile}
                                    summary={summary}
                                    className="profile-boost"
                                />
                            )}
                        </Stack>
                    </Grid.Col>
                )}
                <Grid.Col
                    span={{ base: 12, md: isStudent ? 5 : 8 }}
                    className="profile-grid-column"
                >
                    <Stack gap="xl" className="profile-column">
                        <SectionCard
                            title="Recent activity"
                            icon={<IconBell size={20} />}
                            className="profile-activity"
                            action={
                                <Group gap="xs">
                                    <Button
                                        variant="subtle"
                                        size="compact-sm"
                                        onClick={() => void markAllRead()}
                                        disabled={
                                            !summary?.recentNotifications.some(
                                                (item) => !item.isRead,
                                            )
                                        }
                                    >
                                        Mark all read
                                    </Button>
                                    <Button
                                        variant="subtle"
                                        size="compact-sm"
                                        rightSection={<IconExternalLink size={13} />}
                                        onClick={() => navigate("/notifications")}
                                    >
                                        View all
                                    </Button>
                                </Group>
                            }
                        >
                            {summaryLoading ? (
                                <Stack
                                    gap="md"
                                    role="status"
                                    aria-live="polite"
                                    aria-label="Loading recent activity"
                                >
                                    {Array.from({ length: 3 }, (_, index) => (
                                        <Group key={index} wrap="nowrap" align="flex-start">
                                            <Skeleton circle height={32} />
                                            <Box style={{ flex: 1 }}>
                                                <Skeleton height={14} width="48%" />
                                                <Skeleton height={11} mt={9} />
                                                <Skeleton height={11} width="28%" mt={7} />
                                            </Box>
                                        </Group>
                                    ))}
                                </Stack>
                            ) : !summary ? (
                                <Center py="xl">
                                    <Stack align="center" gap="sm" ta="center">
                                        <ThemeIcon
                                            size={44}
                                            radius="xl"
                                            variant="light"
                                            color="orange"
                                        >
                                            <IconAlertCircle size={22} />
                                        </ThemeIcon>
                                        <Box>
                                            <Text fw={600}>Activity unavailable</Text>
                                            <Text size="sm" c="dimmed" mt={2}>
                                                Refresh the portal snapshot to try again.
                                            </Text>
                                        </Box>
                                        <Button
                                            variant="subtle"
                                            size="compact-sm"
                                            leftSection={<IconRefresh size={14} />}
                                            onClick={() => void loadSummary()}
                                        >
                                            Try again
                                        </Button>
                                    </Stack>
                                </Center>
                            ) : !summary.recentNotifications.length ? (
                                <Center py="xl">
                                    <Stack align="center" gap="xs">
                                        <ThemeIcon
                                            size={44}
                                            radius="xl"
                                            variant="light"
                                            color="gray"
                                        >
                                            <IconBell size={22} />
                                        </ThemeIcon>
                                        <Text fw={600}>No recent activity</Text>
                                        <Text size="sm" c="dimmed">
                                            New portal updates will appear here.
                                        </Text>
                                    </Stack>
                                </Center>
                            ) : (
                                <Stack gap="md" className="profile-activity-list">
                                    {summary.recentNotifications
                                        .slice(0, RECENT_ACTIVITY_LIMIT)
                                        .map((notification, index) => (
                                            <Group
                                                key={notification.id}
                                                align="flex-start"
                                                gap="sm"
                                                wrap="nowrap"
                                                className="activity-item"
                                            >
                                                <Box
                                                    className={`activity-line ${notification.title.toLowerCase().includes("completed") ? "success" : notification.title.toLowerCase().includes("swap request") ? "accent" : "neutral"}`}
                                                >
                                                    {notification.title
                                                        .toLowerCase()
                                                        .includes("completed") ? (
                                                        <IconCircleCheck size={16} />
                                                    ) : notification.title
                                                          .toLowerCase()
                                                          .includes("swap request") ? (
                                                        <IconArrowsLeftRight size={16} />
                                                    ) : (
                                                        <IconBell size={16} />
                                                    )}
                                                </Box>
                                                <Box style={{ flex: 1, minWidth: 0 }}>
                                                    <Group justify="space-between" gap="xs">
                                                        <Text size="sm" fw={650} lineClamp={1}>
                                                            {notification.title}
                                                        </Text>
                                                        {!notification.isRead && (
                                                            <Text
                                                                component="span"
                                                                className="unread-label"
                                                            >
                                                                Unread
                                                            </Text>
                                                        )}
                                                    </Group>
                                                    <Text size="xs" c="dimmed" lineClamp={2} mt={3}>
                                                        {notification.body}
                                                    </Text>
                                                    <Text size="xs" c="dimmed" mt={5}>
                                                        {relativeTime(notification.createdAt)}
                                                    </Text>
                                                </Box>
                                                {index <
                                                    Math.min(
                                                        summary.recentNotifications.length,
                                                        RECENT_ACTIVITY_LIMIT,
                                                    ) -
                                                        1 && <Box className="timeline-stem" />}
                                            </Group>
                                        ))}
                                </Stack>
                            )}
                        </SectionCard>
                    </Stack>
                </Grid.Col>
                {!isStudent && (
                    <Grid.Col span={{ base: 12, md: 4 }} className="profile-grid-column">
                        <SecurityCard onChangePassword={() => setConfirmOpen(true)} />
                    </Grid.Col>
                )}
            </Grid>
            {isStudent && (
                <Grid gap={{ base: "md", sm: "xl" }} className="profile-summary-security-grid">
                    <Grid.Col span={{ base: 12, md: 7 }}>
                        <SectionCard
                            title="Schedule summary"
                            icon={<IconCalendar size={20} />}
                            className="schedule-summary"
                            action={
                                <Button
                                    variant="subtle"
                                    size="compact-sm"
                                    rightSection={<IconChevronRight size={14} />}
                                    onClick={() => navigate("/schedule")}
                                >
                                    Open schedule
                                </Button>
                            }
                        >
                            <ScheduleWeekPreview
                                schedule={weeklySchedule}
                                loading={scheduleLoading}
                                unavailable={scheduleUnavailable}
                                onRetry={() => void loadSchedule()}
                            />
                        </SectionCard>
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, md: 5 }}>
                        <SecurityCard onChangePassword={() => setConfirmOpen(true)} />
                    </Grid.Col>
                </Grid>
            )}
            <Modal
                opened={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title="Change password"
                radius="lg"
                centered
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
                        <Button onClick={() => void handleChangePassword()}>
                            Log out and continue
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}

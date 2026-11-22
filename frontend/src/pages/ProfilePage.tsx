import { useEffect, useState, type ReactNode } from "react";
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
    IconLock,
    IconMail,
    IconRefresh,
    IconSchool,
    IconShieldCheck,
    IconUsers,
    IconArrowsLeftRight,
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
            leftSection={<IconCircleCheck size={13} />}
        >
            {children}
        </Badge>
    );
}
function ScheduleWeekPreview({
    schedule,
    loading,
}: {
    schedule: WeeklySchedule | null;
    loading: boolean;
}) {
    if (loading) {
        return (
            <Box className="schedule-week-preview" aria-label="Loading weekly schedule">
                {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} height={78} radius="md" />
                ))}
            </Box>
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
        <Paper
            withBorder
            radius="lg"
            p="md"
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
        </Paper>
    );
}
function ProfileSkeleton() {
    return (
        <Stack gap="lg" aria-label="Loading profile">
            <Skeleton height={220} radius="lg" />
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

export function ProfilePage() {
    return <StandardProfilePage />;
}

function StandardProfilePage() {
    const [profile, setProfile] = useState<Profile | null>(null);
    const [summary, setSummary] = useState<ProfileSummary | null>(null);
    const [weeklySchedule, setWeeklySchedule] = useState<WeeklySchedule | null>(null);
    const [scheduleLoading, setScheduleLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isRetrying, setIsRetrying] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const { logout } = useAuth();
    const navigate = useNavigate();
    async function loadProfile(retrying = false) {
        setIsRetrying(retrying);
        setError(null);
        try {
            const next = await getProfile();
            setProfile(next);
            void getProfileSummary()
                .then(setSummary)
                .catch(() => setSummary(null));
            if (next.studentId) {
                setScheduleLoading(true);
                void getMySchedule()
                    .then(setWeeklySchedule)
                    .catch(() => setWeeklySchedule(null))
                    .finally(() => setScheduleLoading(false));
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
    }
    useEffect(() => {
        // Initial profile hydration synchronizes this view with the profile API.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadProfile();
    }, []);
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
    return (
        <Stack gap="xl" w="100%" style={{ flex: 1 }} className="profile-dashboard">
            {isAdvisingStudent && <ExtraHoursWalletBanner showWalletLink />}
            <Paper withBorder radius="lg" p={{ base: "md", sm: "xl" }} className="profile-hero">
                <Group justify="space-between" align="center" wrap="wrap" gap="lg">
                    <Group gap="md" align="center" wrap="nowrap">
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
                            <Text component="h1" fz={{ base: 25, sm: 31 }} fw={700}>
                                {profile.fullName}
                            </Text>
                            <Group gap={6}>
                                <IconMail size={16} aria-hidden="true" />
                                <Text size="sm" c="dimmed">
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
                </Group>
            </Paper>
            {summary && (
                <Grid gap={{ base: "md", sm: "xl" }} className="profile-stats-grid">
                    {/* Advisors have 3 cards (4 columns each); students and coordinators have 4 (3 each). */}
                    <Grid.Col span={{ base: 12, xs: 6, md: summary.advisor ? 4 : 3 }}>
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
                                    bottom={
                                        <Text size="xs" c="dimmed">
                                            Available to use
                                        </Text>
                                    }
                                />
                            </Grid.Col>
                        </>
                    )}
                    {summary.advisor && (
                        <>
                            <Grid.Col span={{ base: 12, xs: 6, md: 4 }}>
                                <StatCard
                                    icon={<IconUsers size={20} />}
                                    label="Assigned students"
                                    value={summary.advisor.assignedStudents}
                                    context="Active advising caseload"
                                    bottom={
                                        <Text size="xs" c="dimmed">
                                            Student support overview
                                        </Text>
                                    }
                                />
                            </Grid.Col>
                            <Grid.Col span={{ base: 12, xs: 6, md: 4 }}>
                                <StatCard
                                    icon={<IconBriefcase size={20} />}
                                    label="Advising membership"
                                    value={summary.advisor.inAdvisingSystem ? "Active" : "Inactive"}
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
                                        summary.operations.unassignedStudents ? "orange" : "green"
                                    }
                                    bottom={
                                        <Text size="xs" c="dimmed">
                                            Needs attention
                                        </Text>
                                    }
                                />
                            </Grid.Col>
                        </>
                    )}
                </Grid>
            )}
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
                                                    <Text size="xs" c="dimmed">
                                                        {profile.assignedAdvisor.email}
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
                <Grid.Col span={{ base: 12, md: isStudent ? 5 : 12 }} className="profile-grid-column">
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
                            {!summary?.recentNotifications.length ? (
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
                                                            <Box
                                                                className="unread-dot"
                                                                aria-label="Unread"
                                                            />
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
            </Grid>
            <Grid gap={{ base: "md", sm: "xl" }} className="profile-summary-security-grid">
                {isStudent && (
                    <Grid.Col span={{ base: 12, md: 7 }}>
                        <SectionCard
                            title="Schedule summary"
                            icon={<IconCalendar size={20} />}
                            className="schedule-summary"
                        >
                            <ScheduleWeekPreview
                                schedule={weeklySchedule}
                                loading={scheduleLoading}
                            />
                            <Button
                                variant="light"
                                color="brand"
                                rightSection={<IconExternalLink size={15} />}
                                onClick={() => navigate("/schedule")}
                            >
                                View full schedule
                            </Button>
                        </SectionCard>
                    </Grid.Col>
                )}
                <Grid.Col span={{ base: 12, md: isStudent ? 5 : 12 }}>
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
                                        Resetting your password requires a verification code sent to
                                        your university email.
                                    </Text>
                                </Box>
                            </Group>
                            <Divider />
                            <Button
                                variant="default"
                                fullWidth
                                leftSection={<IconLock size={16} />}
                                onClick={() => setConfirmOpen(true)}
                            >
                                Change password
                            </Button>
                        </Stack>
                    </SectionCard>
                </Grid.Col>
            </Grid>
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

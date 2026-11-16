import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    CopyButton,
    Group,
    Modal,
    Progress,
    SimpleGrid,
    Skeleton,
    Stack,
    Text,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconBell,
    IconCalendarOff,
    IconCheck,
    IconCircleCheck,
    IconCopy,
    IconExternalLink,
    IconCalendar,
    IconChevronRight,
    IconLock,
    IconMail,
    IconUsers,
    IconArrowsLeftRight,
    IconUserCheck,
} from "@tabler/icons-react";
import { ExtraHoursWalletBanner } from "../components/ExtraHoursWalletBanner.tsx";
import { DailyBoostCard } from "../components/DailyBoostCard.tsx";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageStack,
    Panel,
    RecordRow,
    SectionLabel,
    StatStrip,
    type StatItem,
} from "../components/ui/index.tsx";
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
function StatusBadge({ children, color = "green" }: { children: ReactNode; color?: string }) {
    return (
        <Badge
            variant="light"
            color={color}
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
    if (loading) return <LoadingState label="Loading weekly schedule…" />;

    if (unavailable) {
        return (
            <ErrorState
                message="Schedule unavailable. We couldn’t load today’s classes."
                onRetry={onRetry}
            />
        );
    }

    const today = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date());
    const meetings = (schedule?.meetings ?? [])
        .filter((meeting) => meeting.day.toLowerCase() === today.toLowerCase())
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

    if (!meetings.length) {
        return (
            <EmptyState
                icon={IconCalendarOff}
                title={today}
                description="No scheduled slots today."
            />
        );
    }

    return (
        <Box>
            <SectionLabel
                right={
                    <Badge variant="light" color="brand">
                        {meetings.length} {meetings.length === 1 ? "slot" : "slots"}
                    </Badge>
                }
            >
                Today · {today}
            </SectionLabel>
            <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing={8}>
                {meetings.map((meeting) => (
                    <RecordRow
                        key={`${meeting.courseCode}-${meeting.sessionType}-${meeting.startTime}`}
                    >
                        <Text fz={14} fw={650} lineClamp={1}>
                            {meeting.courseCode}
                        </Text>
                        <Text fz={12} c="var(--app-text-muted)">
                            {meeting.startTime}–{meeting.endTime}
                        </Text>
                        <Text fz={12} c="var(--app-text-muted)" lineClamp={1}>
                            {meeting.location}
                        </Text>
                    </RecordRow>
                ))}
            </SimpleGrid>
        </Box>
    );
}

function SecurityCard({ onChangePassword }: { onChangePassword: () => void }) {
    return (
        <Panel title="Security" h="100%">
            <Stack gap={12}>
                <RecordRow>
                    <Group align="flex-start" wrap="nowrap" gap={12}>
                        <ThemeIcon variant="light" color="green" radius="md" size={36}>
                            <IconLock size={18} />
                        </ThemeIcon>
                        <Box miw={0}>
                            <Text fz={14} fw={650}>
                                Password protected
                            </Text>
                            <Text fz={13} c="var(--app-text-muted)" mt={2}>
                                Resetting your password requires a verification code sent to your
                                university email.
                            </Text>
                        </Box>
                    </Group>
                </RecordRow>
                <Button
                    variant="default"
                    fullWidth
                    leftSection={<IconLock size={16} />}
                    onClick={onChangePassword}
                >
                    Change password
                </Button>
            </Stack>
        </Panel>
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
            <PageStack>
                <ErrorState
                    message={error}
                    onRetry={isRetrying ? undefined : () => void loadProfile(true)}
                />
            </PageStack>
        );
    if (!profile)
        return (
            <PageStack>
                <LoadingState label="Loading profile…" />
            </PageStack>
        );
    const isStudent = profile.studentId != null,
        isAdvisingStudent = profile.role === "Advising Student",
        major = MAJOR_NAMES[profile.major ?? ""] ?? profile.major,
        student = summary?.student,
        standingColor = profile.academicStanding === "Probation" ? "red" : "green";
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

    // Key numbers for the stat strip, by role.
    const stats: StatItem[] = [];
    if (summary) {
        stats.push({
            label: summary.unreadNotifications
                ? "Unread notifications"
                : "Notifications · all caught up",
            value: summary.unreadNotifications,
            tone: summary.unreadNotifications ? "orange" : "green",
            onClick: () => navigate("/notifications"),
        });
        if (student) {
            stats.push(
                {
                    label: "Current GPA (out of 4.0)",
                    value: student.gpa?.toFixed(2) ?? "—",
                    tone: "brand",
                },
                {
                    label: "Completed hours (of 140)",
                    value: student.completedHours ?? 0,
                    tone: "green",
                },
                {
                    label: "Wallet balance",
                    value: `${(student.walletBalance ?? 0).toLocaleString()} EGP`,
                    tone: "orange",
                    onClick: () => navigate("/wallet"),
                },
            );
        }
        if (summary.advisor) {
            stats.push(
                {
                    label: "Assigned students",
                    value: summary.advisor.assignedStudents,
                    tone: "brand",
                    onClick: () => navigate("/advising-students"),
                },
                {
                    label: "Advising membership",
                    value: summary.advisor.inAdvisingSystem ? "Active" : "Inactive",
                    tone: summary.advisor.inAdvisingSystem ? "green" : "gray",
                },
            );
        }
        if (summary.operations) {
            stats.push(
                {
                    label: "Active advisors",
                    value: summary.operations.activeAdvisors,
                    tone: "brand",
                },
                {
                    label: "Advising students",
                    value: summary.operations.advisingStudents,
                    tone: "green",
                },
                {
                    label: "Unassigned students",
                    value: summary.operations.unassignedStudents,
                    tone: summary.operations.unassignedStudents ? "orange" : "green",
                    onClick:
                        profile.role === "Coordinator"
                            ? () => navigate("/advisor-assignments")
                            : undefined,
                },
            );
        }
    }

    const activityPanel = (
        <Panel
            title="Recent activity"
            h="100%"
            actions={
                <>
                    <Button
                        variant="subtle"
                        size="compact-sm"
                        onClick={() => void markAllRead()}
                        disabled={!summary?.recentNotifications.some((item) => !item.isRead)}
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
                </>
            }
        >
            {summaryLoading ? (
                <LoadingState label="Loading recent activity…" />
            ) : !summary ? (
                <ErrorState
                    message="Activity unavailable. Refresh the portal snapshot to try again."
                    onRetry={() => void loadSummary()}
                />
            ) : !summary.recentNotifications.length ? (
                <EmptyState
                    icon={IconBell}
                    title="No recent activity"
                    description="New portal updates will appear here."
                />
            ) : (
                <Stack gap={8}>
                    {summary.recentNotifications
                        .slice(0, RECENT_ACTIVITY_LIMIT)
                        .map((notification) => {
                            const title = notification.title.toLowerCase();
                            const completed = title.includes("completed");
                            const swap = title.includes("swap request");
                            return (
                                <RecordRow key={notification.id}>
                                    <Group align="flex-start" gap={12} wrap="nowrap">
                                        <ThemeIcon
                                            variant="light"
                                            radius="md"
                                            size={32}
                                            color={completed ? "green" : swap ? "brand" : "gray"}
                                        >
                                            {completed ? (
                                                <IconCircleCheck size={16} />
                                            ) : swap ? (
                                                <IconArrowsLeftRight size={16} />
                                            ) : (
                                                <IconBell size={16} />
                                            )}
                                        </ThemeIcon>
                                        <Box style={{ flex: 1, minWidth: 0 }}>
                                            <Group justify="space-between" gap="xs" wrap="nowrap">
                                                <Text fz={14} fw={650} lineClamp={1}>
                                                    {notification.title}
                                                </Text>
                                                {!notification.isRead && (
                                                    <Badge variant="light" color="brand" size="sm">
                                                        Unread
                                                    </Badge>
                                                )}
                                            </Group>
                                            <Text
                                                fz={13}
                                                c="var(--app-text-muted)"
                                                lineClamp={2}
                                                mt={2}
                                            >
                                                {notification.body}
                                            </Text>
                                            <Text fz={12} c="var(--app-text-muted)" mt={4}>
                                                {relativeTime(notification.createdAt)}
                                            </Text>
                                        </Box>
                                    </Group>
                                </RecordRow>
                            );
                        })}
                </Stack>
            )}
        </Panel>
    );

    const semesterPercent = Math.min(100, ((profile.currentSemester ?? 0) / 10) * 100);

    return (
        <PageStack>
            {isAdvisingStudent && <ExtraHoursWalletBanner showWalletLink />}
            {!profile.isActive && (
                <Alert
                    color="red"
                    variant="light"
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
                    variant="light"
                    icon={<IconAlertCircle size={19} />}
                    title="Academic attention recommended"
                >
                    Your academic standing is currently probation. Review your progress and connect
                    with your advisor for the next steps.
                </Alert>
            )}

            {/* Identity and next step */}
            <Panel>
                <Group justify="space-between" align="center" gap="lg" wrap="wrap">
                    <Group
                        gap="md"
                        align="center"
                        wrap="nowrap"
                        style={{ minWidth: 0, flex: "1 1 360px" }}
                    >
                        <Avatar
                            size={64}
                            radius="xl"
                            color="brand"
                            variant="light"
                            aria-label={`${profile.fullName}'s initials`}
                        >
                            <Text fz={22} fw={650} c="inherit">
                                {initials(profile.fullName)}
                            </Text>
                        </Avatar>
                        <Stack gap={6} style={{ minWidth: 0 }}>
                            <Group gap="xs">
                                <Badge variant="light" color="brand">
                                    {profile.role}
                                </Badge>
                                <StatusBadge color={profile.isActive ? "green" : "red"}>
                                    {profile.isActive ? "Active account" : "Inactive account"}
                                </StatusBadge>
                            </Group>
                            <Text fz={{ base: 20, sm: 22 }} fw={650} lh={1.2}>
                                {profile.fullName}
                            </Text>
                            <Group gap={6} wrap="nowrap">
                                <IconMail
                                    size={16}
                                    aria-hidden="true"
                                    color="var(--app-text-muted)"
                                />
                                <Text fz={14} c="var(--app-text-muted)" truncate>
                                    {profile.email}
                                </Text>
                                <CopyButton value={profile.email}>
                                    {({ copied, copy }) => (
                                        <Tooltip label={copied ? "Copied" : "Copy email"}>
                                            <ActionIcon
                                                aria-label="Copy university email"
                                                variant="subtle"
                                                color="gray"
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
                            <Text fz={13} c="var(--app-text-muted)" maw={560} lh={1.5}>
                                {ROLE_CONTEXT[profile.role] ??
                                    "Your university profile, activity, and account access in one place."}
                            </Text>
                        </Stack>
                    </Group>
                    <Stack gap={8} maw={320} style={{ flex: "0 1 300px" }}>
                        <Box>
                            <Text fz={14} fw={650}>
                                Continue your work
                            </Text>
                            <Text fz={13} c="var(--app-text-muted)" mt={2} lh={1.5}>
                                {isStudent
                                    ? "See today’s classes and stay on top of your academic day."
                                    : "Open the area most relevant to your responsibilities today."}
                            </Text>
                        </Box>
                        <Button
                            variant="filled"
                            color="brand"
                            rightSection={<IconChevronRight size={16} />}
                            leftSection={primaryAction.icon}
                            onClick={() => navigate(primaryAction.path)}
                        >
                            {primaryAction.label}
                        </Button>
                    </Stack>
                </Group>
            </Panel>

            {/* Key numbers */}
            {summaryLoading ? (
                <SimpleGrid
                    cols={{ base: 2, md: 4 }}
                    spacing={12}
                    role="status"
                    aria-live="polite"
                    aria-label="Loading profile overview"
                >
                    {Array.from({ length: 4 }, (_, index) => (
                        <Skeleton key={index} height={84} radius={20} />
                    ))}
                </SimpleGrid>
            ) : summary ? (
                <StatStrip items={stats} />
            ) : (
                <ErrorState
                    message="Overview unavailable. Your profile is available, but this snapshot could not be loaded."
                    onRetry={() => void loadSummary()}
                />
            )}

            {isStudent ? (
                <SimpleGrid cols={{ base: 1, md: 2 }} spacing={16} style={{ alignItems: "start" }}>
                    <Stack gap={16}>
                        <Panel title="Academic information">
                            <Stack gap={16}>
                                <SimpleGrid
                                    cols={{ base: 1, xs: 2 }}
                                    spacing={16}
                                    verticalSpacing={14}
                                >
                                    <Field label="Student type">{profile.studentType ?? "—"}</Field>
                                    <Field label="Major">{major ?? "—"}</Field>
                                    <Field label="Current semester">
                                        Semester {profile.currentSemester ?? "—"}
                                    </Field>
                                    <Field label="Academic standing">
                                        <StatusBadge color={standingColor}>
                                            {profile.academicStanding ?? "—"}
                                        </StatusBadge>
                                    </Field>
                                    {isAdvisingStudent && (
                                        <Field label="Assigned advisor">
                                            {profile.assignedAdvisor?.fullName ??
                                                "Not yet assigned"}
                                            {profile.assignedAdvisor && (
                                                <Box>
                                                    <Button
                                                        component="a"
                                                        href={`mailto:${profile.assignedAdvisor.email}`}
                                                        variant="subtle"
                                                        size="compact-sm"
                                                        ml={-8}
                                                        leftSection={<IconMail size={14} />}
                                                    >
                                                        Contact advisor
                                                    </Button>
                                                </Box>
                                            )}
                                            {!profile.assignedAdvisor && (
                                                <Text
                                                    fz={12}
                                                    c="var(--mantine-color-orange-text)"
                                                    fw={600}
                                                >
                                                    Assignment is pending. Check My advisor for
                                                    updates.
                                                </Text>
                                            )}
                                        </Field>
                                    )}
                                </SimpleGrid>
                                {isAdvisingStudent && profile.advisingReasons?.length ? (
                                    <Field label="Advising reasons">
                                        {profile.advisingReasons.join(", ")}
                                    </Field>
                                ) : null}
                                <Box>
                                    <Group justify="space-between" mb={6}>
                                        <Text fz={12} c="var(--app-text-muted)">
                                            Semester {profile.currentSemester ?? "—"} of 10
                                        </Text>
                                        <Text fz={12} c="var(--app-text-muted)">
                                            {semesterPercent}%
                                        </Text>
                                    </Group>
                                    <Progress
                                        value={semesterPercent}
                                        size={6}
                                        radius="xl"
                                        color="brand"
                                        aria-label="Semester progress"
                                    />
                                </Box>
                            </Stack>
                        </Panel>
                        <DailyBoostCard profile={profile} summary={summary} />
                    </Stack>
                    {activityPanel}
                </SimpleGrid>
            ) : (
                <SimpleGrid
                    cols={{ base: 1, md: 2 }}
                    spacing={16}
                    style={{ alignItems: "stretch" }}
                >
                    {activityPanel}
                    <SecurityCard onChangePassword={() => setConfirmOpen(true)} />
                </SimpleGrid>
            )}

            {isStudent && (
                <SimpleGrid
                    cols={{ base: 1, md: 2 }}
                    spacing={16}
                    style={{ alignItems: "stretch" }}
                >
                    <Panel
                        title="Schedule summary"
                        actions={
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
                    </Panel>
                    <SecurityCard onChangePassword={() => setConfirmOpen(true)} />
                </SimpleGrid>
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
                        <Button
                            variant="filled"
                            color="brand"
                            onClick={() => void handleChangePassword()}
                        >
                            Log out and continue
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </PageStack>
    );
}

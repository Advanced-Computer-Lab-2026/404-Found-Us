import type { ReactNode } from "react";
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
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconCalendar,
    IconChartLine,
    IconCheck,
    IconCopy,
    IconHourglass,
    IconId,
    IconMail,
    IconSchool,
    IconShieldCheck,
} from "@tabler/icons-react";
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

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Paper p={24} h="100%">
            <Text component="h2" fz="md" fw={600} mb={16}>
                {title}
            </Text>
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

/** One figure from a student's record, with what it is. */
function StatTile({
    icon: Icon,
    label,
    children,
}: {
    icon: typeof IconSchool;
    label: string;
    children: ReactNode;
}) {
    return (
        <Paper p={20}>
            <Group gap={14} wrap="nowrap">
                <ThemeIcon size={44} radius="md" variant="light" aria-hidden>
                    <Icon size={22} />
                </ThemeIcon>
                <Stack gap={2} miw={0}>
                    <Text fz="xs" c="dimmed">
                        {label}
                    </Text>
                    {typeof children === "string" ? (
                        <Text fz="xl" fw={700} lh={1.2}>
                            {children}
                        </Text>
                    ) : (
                        children
                    )}
                </Stack>
            </Group>
        </Paper>
    );
}

/** Req 4: a student's academic details, the figures first. */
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
        <>
            <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={16}>
                <StatTile icon={IconChartLine} label="GPA">
                    {formatGpa(gpa)}
                </StatTile>
                <StatTile icon={IconHourglass} label="Completed hours">
                    {formatOptionalNumber(completedHours)}
                </StatTile>
                <StatTile icon={IconCalendar} label="Current semester">
                    {profile.currentSemester ? `Semester ${profile.currentSemester}` : "—"}
                </StatTile>
                <StatTile icon={IconShieldCheck} label="Academic standing">
                    <StatusBadge status={profile.academicStanding ?? "—"} size="lg" mt={4} />
                </StatTile>
            </SimpleGrid>

            {advising && (
                <Section title="Advising">
                    <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing={24} verticalSpacing={20}>
                        <Detail label="Assigned advisor" hint={profile.assignedAdvisor?.email}>
                            {profile.assignedAdvisor?.fullName ?? "Not yet assigned"}
                        </Detail>
                        <Detail label="Schedule status">
                            <StatusBadge status={profile.scheduleStatus} />
                        </Detail>
                        {Boolean(profile.advisingReasons?.length) && (
                            <Detail label="Advising reasons">
                                {profile.advisingReasons!.join(", ")}
                            </Detail>
                        )}
                    </SimpleGrid>
                </Section>
            )}
        </>
    );
}

export function ProfilePage() {
    const {
        data: profile,
        error,
        reload,
    } = useLoad(getProfile, "", {
        fallback: "We couldn't load your profile. Please try again.",
    });
    const { data: summary } = useLoad(getProfileSummary);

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
                        {isStudent && (
                            <Group gap={16} c="dimmed">
                                <Group gap={6}>
                                    <IconId size={16} aria-hidden />
                                    <Text fz="sm" fw={600} c="var(--mantine-color-text)">
                                        {profile.studentId}
                                    </Text>
                                </Group>
                                {profile.major && (
                                    <Group gap={6}>
                                        <IconSchool size={16} aria-hidden />
                                        <Text fz="sm">
                                            {MAJOR_NAMES[profile.major] ?? profile.major}
                                        </Text>
                                    </Group>
                                )}
                            </Group>
                        )}
                        <Group gap={6} c="dimmed">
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
        </Stack>
    );
}

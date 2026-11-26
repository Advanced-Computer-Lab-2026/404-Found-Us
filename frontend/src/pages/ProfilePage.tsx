import type { ReactNode } from "react";
import {
    ActionIcon,
    Avatar,
    Badge,
    CopyButton,
    Divider,
    Group,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconCheck, IconCopy, IconId, IconMail, IconSchool } from "@tabler/icons-react";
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

/** An email with a button that copies it; `strong` matches the bold values beside it. */
function CopyableEmail({
    email,
    label,
    strong = false,
}: {
    email: string;
    label: string;
    strong?: boolean;
}) {
    return (
        <Group gap={6} wrap="nowrap" miw={0}>
            <Text
                fz={strong ? "md" : "sm"}
                fw={strong ? 700 : undefined}
                c={strong ? undefined : "dimmed"}
                lh={strong ? 1.4 : undefined}
                truncate
            >
                {email}
            </Text>
            <CopyButton value={email}>
                {({ copied, copy }) => (
                    <Tooltip label={copied ? "Copied" : "Copy email"}>
                        <ActionIcon aria-label={label} variant="subtle" size="sm" onClick={copy}>
                            {copied ? <IconCheck size={15} /> : <IconCopy size={15} />}
                        </ActionIcon>
                    </Tooltip>
                )}
            </CopyButton>
        </Group>
    );
}

/** A value in the advising card: smaller than the figures above, since it is text. */
function TextValue({ children }: { children: ReactNode }) {
    return (
        <Text fz="md" fw={700} lh={1.4}>
            {children}
        </Text>
    );
}

/**
 * One figure from a student's record inside the shared stats card. Every figure
 * after the first has a thin line on its left, so the four read as one strip.
 */
function Stat({
    label,
    first = false,
    children,
}: {
    label: string;
    first?: boolean;
    children: ReactNode;
}) {
    return (
        <Stack
            gap={4}
            px={20}
            py={4}
            style={first ? undefined : { borderLeft: "1px solid var(--mantine-color-gray-2)" }}
        >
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
            {/* One card: the figures, and for an advising student their advising details below. */}
            <Paper py={20} px={4}>
                {/* Req 4: a normal student's schedule status is a fifth figure here; an
                    advising student's is in the advising card below. */}
                <SimpleGrid cols={advising ? 4 : 5} spacing={0}>
                    <Stat label="GPA" first>
                        {formatGpa(gpa)}
                    </Stat>
                    <Stat label="Completed hours">{formatOptionalNumber(completedHours)}</Stat>
                    <Stat label="Current semester">
                        {profile.currentSemester ? `Semester ${profile.currentSemester}` : "—"}
                    </Stat>
                    <Stat label="Academic standing">
                        <StatusBadge
                            status={profile.academicStanding ?? "—"}
                            size="lg"
                            w="fit-content"
                        />
                    </Stat>
                    {!advising && (
                        <Stat label="Schedule status">
                            <StatusBadge
                                status={profile.scheduleStatus}
                                size="lg"
                                w="fit-content"
                            />
                        </Stat>
                    )}
                </SimpleGrid>

                {/* An advising student's advising details are a second row of the same
                    card: same four columns and dividers, a thin line between the rows. */}
                {advising && (
                    <>
                        <Divider my={18} mx={20} />
                        <SimpleGrid cols={4} spacing={0}>
                            <Stat label="Assigned advisor" first>
                                <TextValue>
                                    {profile.assignedAdvisor?.fullName ?? "Not yet assigned"}
                                </TextValue>
                            </Stat>
                            <Stat label="Advisor email">
                                {profile.assignedAdvisor ? (
                                    <CopyableEmail
                                        email={profile.assignedAdvisor.email}
                                        label="Copy advisor email"
                                        strong
                                    />
                                ) : (
                                    <TextValue>—</TextValue>
                                )}
                            </Stat>
                            <Stat label="Schedule status">
                                <StatusBadge
                                    status={profile.scheduleStatus}
                                    size="lg"
                                    w="fit-content"
                                />
                            </Stat>
                            <Stat label="Advising reasons">
                                <TextValue>
                                    {profile.advisingReasons?.length
                                        ? profile.advisingReasons.join(", ")
                                        : "—"}
                                </TextValue>
                            </Stat>
                        </SimpleGrid>
                    </>
                )}
            </Paper>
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
                        <Group gap={6} c="dimmed" wrap="nowrap">
                            <IconMail size={16} aria-hidden />
                            <CopyableEmail email={profile.email} label="Copy university email" />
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

import type { ReactNode } from "react";
import {
    Avatar,
    Badge,
    Box,
    Divider,
    Group,
    Paper,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
import { IconId, IconMail, IconSchool } from "@tabler/icons-react";
import { CopyableEmail } from "../components/ui/CopyableEmail.tsx";
import { DailyBoostCard } from "../components/DailyBoostCard.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { getProfile, getProfileSummary, type Profile } from "../api/profile.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatGpa, formatOptionalNumber, initials } from "../utils/format.ts";
import { getAllUsers, getStudents } from "../api/students.ts";
import { getAdvisors } from "../api/advisors.ts";

const MAJOR_NAMES: Record<string, string> = {
    CS: "Computer Science & Engineering",
    DMET: "Digital Media Engineering & Technology",
};

const STAFF_OFFICES: Record<
    string,
       { faculty?: string; office: string; floor: string; officeHours?: string }
> = {
    "advisor1@guc.edu.eg": {
        faculty: "Media Engineering and Technology",
        office: "C7.205",
        floor: "2nd floor",
        officeHours: "Sun 10:00–12:00",
    },
        "coordinator@guc.edu.eg": {
        office: "C7.101",
        floor: "1st floor",
    },
};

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
/** The shape of one entry in STAFF_OFFICES. */
type StaffOffice = (typeof STAFF_OFFICES)[string];



/**
 * Full-page profile for staff listed in STAFF_OFFICES:
 * identity card on the left, hardcoded office details on the right, same height.
 */
/**
 * Profile for staff listed in STAFF_OFFICES: a cover band, the initials overlapping it,
 * name, role and email under it, then the office details as one strip of figures.
 */
function StaffProfile({
    profile,
    office,
    children,
}: {
    profile: Profile;
    office: StaffOffice;
    /** Extra strips under the office details (the coordinator's figures). */
    children?: ReactNode;
}) {
    return (
        <Paper p={0} style={{ overflow: "hidden" }}>
            {/* Cover band across the top of the card */}
            <Box
                h={140}
                style={{
                    background:
                        "linear-gradient(120deg, var(--mantine-color-brand-1), var(--mantine-color-brand-3))",
                }}
            />

            {/* Initials overlapping the band, with name and role beside them */}
            <Box px={32} pb={24}>
                <Group align="flex-end" gap={16} mt={-40} wrap="nowrap">
                    <Avatar
                        size={96}
                        radius={999}
                        color="brand"
                        aria-hidden
                        style={{ border: "4px solid white" }}
                    >
                        {initials(profile.fullName)}
                    </Avatar>
                    <Stack gap={2} pb={6}>
                        <Group gap={10}>
                            <Text component="h2" fz="xxl" fw={700} lh={1.2}>
                                {profile.fullName}
                            </Text>
                            {!profile.isActive && <StatusBadge status="Inactive" size="lg" />}
                        </Group>
                        <Text fz="sm" c="dimmed">
                            {profile.role}
                        </Text>
                    </Stack>
                </Group>
                <Group gap={6} c="dimmed" wrap="nowrap" mt={14}>
                    <IconMail size={16} aria-hidden />
                    <CopyableEmail email={profile.email} label="Copy university email" />
                </Group>
            </Box>

            {/* Office details: one strip, same style as the student figures */}
                        {/* Office details: one strip; 4 figures with office hours, 3 without */}
            <Divider />
                        <SimpleGrid
                // Office and Floor always; Faculty and Office hours only when the entry has them
                cols={{
                    base: 2,
                    md: 2 + (office.faculty ? 1 : 0) + (office.officeHours ? 1 : 0),
                }}
                spacing={0}
                py={20}
                px={12}
            >
                {office.faculty && (
                    <Stat label="Faculty" first>
                        <TextValue>{office.faculty}</TextValue>
                    </Stat>
                )}
                {/* Office is the first figure (no left line) when there is no Faculty */}
                <Stat label="Office" first={!office.faculty}>
                    <TextValue>{office.office}</TextValue>
                </Stat>
                <Stat label="Floor">
                    <TextValue>{office.floor}</TextValue>
                </Stat>
                {office.officeHours && (
                    <Stat label="Office hours">
                        <TextValue>{office.officeHours}</TextValue>
                    </Stat>
                )}
            </SimpleGrid>

            {/* Extra strips passed in by the caller, e.g. the coordinator's figures */}
            {children}
        </Paper>
    );
}
/** Coordinator figures (Req 11–14): advisors, advising students, and students still without an advisor. */
function CoordinatorFigures() {
    const { data: advisors } = useLoad(getAdvisors);
    // The full student list (Req 6, the Student directory's data), filtered to advising students
    const { data: allStudents } = useLoad(() => getStudents());
    const students = allStudents?.filter((s) => s.studentType === "Advising");
    // "—" while loading, or if the request is not allowed
    const show = (n: number | undefined) => (n === undefined ? "—" : String(n));

    return (
        <>
            <Divider />
            <SimpleGrid cols={{ base: 2, md: 2 }} spacing={0} py={20} px={12}>
                <Stat label="Advisors" first>
                    {show(advisors?.length)}
                </Stat>
                <Stat label="Advising students">{show(students?.length)}</Stat>
                
            </SimpleGrid>
        </>
    );
}
/** Administrator profile: same card as StaffProfile, with account figures instead of office details. */
function AdminProfile({ profile }: { profile: Profile }) {
    const { data: users } = useLoad(getAllUsers);

    const show = (n: number | undefined) => (n === undefined ? "—" : String(n));
    const count = (role: string) => show(users?.filter((u) => u.role === role).length);
    const inactive = users?.filter((u) => !u.isActive).length;

    return (
        <Paper p={0} style={{ overflow: "hidden" }}>
            <Box
                h={140}
                style={{
                    background:
                        "linear-gradient(120deg, var(--mantine-color-brand-1), var(--mantine-color-brand-3))",
                }}
            />

            <Box px={32} pb={24}>
                <Group align="flex-end" gap={16} mt={-40} wrap="nowrap">
                    <Avatar
                        size={96}
                        radius={999}
                        color="brand"
                        aria-hidden
                        style={{ border: "4px solid white" }}
                    >
                        {initials(profile.fullName)}
                    </Avatar>
                    <Stack gap={2} pb={6}>
                        <Text component="h2" fz="xxl" fw={700} lh={1.2}>
                            {profile.fullName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {profile.role}
                        </Text>
                    </Stack>
                </Group>
                <Group gap={6} c="dimmed" wrap="nowrap" mt={14}>
                    <IconMail size={16} aria-hidden />
                    <CopyableEmail email={profile.email} label="Copy university email" />
                </Group>
            </Box>

            <Divider />
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing={0} py={20} px={12}>
                <Stat label="Total users" first>
                    {show(users?.length)}
                </Stat>
                <Stat label="Active accounts">
{show(users ? users.length - (inactive ?? 0) : undefined)}
                </Stat>
                <Stat label="Inactive accounts">{show(inactive)}</Stat>
                <Stat label="Administrators">{count("Administrator")}</Stat>
            </SimpleGrid>

            <Divider />
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing={0} py={20} px={12}>
                <Stat label="Normal students" first>
                    {count("Normal Student")}
                </Stat>
                <Stat label="Advising students">{count("Advising Student")}</Stat>
                <Stat label="Advisors">{count("Advisor")}</Stat>
                <Stat label="Coordinators">{count("Coordinator")}</Stat>
            </SimpleGrid>
        </Paper>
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
        // Staff listed in STAFF_OFFICES get the two-card layout; everyone else keeps the page below.
    const office = isStudent ? undefined : STAFF_OFFICES[profile.email.toLowerCase()];
        if (office)
        return (
            <StaffProfile profile={profile} office={office}>
                {profile.role === "Coordinator" && <CoordinatorFigures />}
            </StaffProfile>
        );
    if (profile.role === "Administrator") return <AdminProfile profile={profile} />;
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

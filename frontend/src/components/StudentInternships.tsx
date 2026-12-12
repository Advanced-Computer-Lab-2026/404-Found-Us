import type { ReactNode } from "react";
import {
    Avatar,
    Badge,
    Divider,
    Group,
    Paper,
    Progress,
    SimpleGrid,
    Stack,
    Text,
    ThemeIcon,
    Title,
} from "@mantine/core";
import {
    IconCalendarEvent,
    IconClock,
    IconHourglass,
    IconSchool,
    IconUser,
    IconUsers,
} from "@tabler/icons-react";
import type { InternshipPosting, StudentInternship } from "../api/internships.ts";
import { EmptyState } from "./ui/PageStates.tsx";
import { daysUntil, formatDate, formatRelative, initials } from "../utils/format.ts";

/**
 * Req 129 and 132: the internship postings linked to one student, shown as a
 * feed of full posts (like a social post): who posted it, the whole
 * description, and every detail of the internship.
 */
export function StudentInternships({
    items,
    highlightId,
    emptyText,
    renderFooter,
}: {
    items: StudentInternship[];
    highlightId?: string | null;
    emptyText: string;
    /** Req 133: optional actions under each post (the student's "View details"). */
    renderFooter?: (posting: InternshipPosting) => ReactNode;
}) {
    if (items.length === 0)
        return <EmptyState framed title="No internship postings" text={emptyText} />;
    return (
        <Stack gap="lg" maw={760}>
            {items.map(({ posting, status }) => (
                <InternshipPost
                    key={posting._id}
                    posting={posting}
                    highlighted={highlightId === posting._id}
                    footer={renderFooter?.(posting)}
                    badge={
                        <Badge
                            variant="light"
                            color={
                                status === "Applied"
                                    ? "blue"
                                    : status === "Accepted"
                                      ? "green"
                                      : status === "Rejected"
                                        ? "red"
                                        : "gray"
                            }
                        >
                            {status === "Eligible" ? "Open to you" : status}
                        </Badge>
                    }
                />
            ))}
        </Stack>
    );
}

/** "Closes today", "3 days left", "Closed". */
function deadlineLabel(deadline: string) {
    const days = daysUntil(deadline);
    if (days === null) return "";
    if (days < 0) return "Sign-up closed";
    if (days === 0) return "Closes today";
    if (days === 1) return "Closes tomorrow";
    return `${days} days left to apply`;
}

/**
 * One internship posting as a full post: who posted it, the whole description,
 * every detail, and its seats. Shared by the student feed and the
 * Coordinator's pages; `badge` sits top-right, `footer` (actions) at the end.
 */
export function InternshipPost({
    posting,
    highlighted = false,
    badge,
    footer,
}: {
    posting: InternshipPosting;
    highlighted?: boolean;
    badge?: ReactNode;
    footer?: ReactNode;
}) {
    const capacity = posting.capacity;
    const left = posting.remainingSeats ?? capacity;
    const taken = capacity - left;
    const full = left === 0;
    const days = daysUntil(posting.signUpDeadline);
    const urgent = days !== null && days >= 0 && days <= 3;

    return (
        <Paper
            component="article"
            withBorder
            radius="lg"
            p={0}
            id={`internship-${posting._id}`}
            aria-label={posting.title}
            style={
                highlighted
                    ? {
                          borderColor: "var(--mantine-primary-color-filled)",
                          boxShadow: "0 0 0 2px var(--mantine-primary-color-light)",
                      }
                    : undefined
            }
        >
            {/* Who posted it */}
            <Group justify="space-between" align="flex-start" p="lg" pb="sm" wrap="nowrap">
                <Group gap="sm" wrap="nowrap">
                    <Avatar radius="xl" size={48} color="blue" variant="light">
                        {initials(posting.supervisorName)}
                    </Avatar>
                    <div>
                        <Text fw={600} fz="sm">
                            {posting.supervisorName}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Internship supervisor · Internal internship
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Posted {formatRelative(posting.createdAt)}
                        </Text>
                    </div>
                </Group>
                {badge}
            </Group>

            {/* The post itself */}
            <Stack gap="sm" px="lg" pb="md">
                <Title order={3} fz={20}>
                    {posting.title}
                </Title>
                <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                    {posting.description}
                </Text>
                <Group gap="xs" mt={4}>
                    <Chip icon={<IconClock size={14} />}>{posting.durationWeeks} weeks</Chip>
                    <Chip icon={<IconCalendarEvent size={14} />}>
                        Starts {formatDate(posting.startDate)}
                    </Chip>
                    <Chip icon={<IconHourglass size={14} />} color={urgent ? "orange" : undefined}>
                        {deadlineLabel(posting.signUpDeadline)}
                    </Chip>
                    <Chip icon={<IconUsers size={14} />} color={full ? "red" : "green"}>
                        {full ? "No seats left" : `${left} seat${left === 1 ? "" : "s"} left`}
                    </Chip>
                </Group>
            </Stack>

            <Divider />

            {/* Every detail */}
            <Stack gap="md" p="lg">
                <Text fw={600} fz="sm">
                    About this internship
                </Text>
                <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }} spacing="md" verticalSpacing="md">
                    <Detail icon={<IconUser size={16} />} label="Supervisor">
                        {posting.supervisorName}
                    </Detail>
                    <Detail icon={<IconClock size={16} />} label="Duration">
                        {posting.durationWeeks} weeks
                    </Detail>
                    <Detail icon={<IconCalendarEvent size={16} />} label="Start date">
                        {formatDate(posting.startDate)}
                    </Detail>
                    <Detail icon={<IconCalendarEvent size={16} />} label="End date">
                        {formatDate(posting.endDate)}
                    </Detail>
                    <Detail icon={<IconHourglass size={16} />} label="Sign-up deadline">
                        {formatDate(posting.signUpDeadline)}
                    </Detail>
                    <Detail icon={<IconUsers size={16} />} label="Capacity">
                        {capacity} student{capacity === 1 ? "" : "s"}
                    </Detail>
                    <Detail icon={<IconSchool size={16} />} label="Eligible majors">
                        {posting.eligibleMajors.join(", ")}
                    </Detail>
                    <Detail icon={<IconSchool size={16} />} label="Eligible semesters">
                        {posting.eligibleSemesters.join(", ")}
                    </Detail>
                </SimpleGrid>
            </Stack>

            <Divider />

            {/* Seats */}
            <Stack gap={6} p="lg" pt="md">
                <Group justify="space-between">
                    <Text fz="sm" fw={500}>
                        {left} of {capacity} seats remaining
                    </Text>
                    <Text fz="xs" c="dimmed">
                        {taken} signed up
                    </Text>
                </Group>
                <Progress
                    value={capacity ? (taken / capacity) * 100 : 0}
                    color={full ? "red" : "green"}
                    size="sm"
                    radius="xl"
                    aria-label={`${taken} of ${capacity} seats taken`}
                />
            </Stack>
            {footer && (
                <>
                    <Divider />
                    <Group justify="space-between" px="lg" py="sm" gap="xs">
                        {footer}
                    </Group>
                </>
            )}
        </Paper>
    );
}

function Chip({ icon, color, children }: { icon: ReactNode; color?: string; children: ReactNode }) {
    return (
        <Badge
            variant="light"
            color={color ?? "gray"}
            size="lg"
            radius="xl"
            leftSection={icon}
            styles={{ label: { textTransform: "none", fontWeight: 500 } }}
        >
            {children}
        </Badge>
    );
}

function Detail({
    icon,
    label,
    children,
}: {
    icon: ReactNode;
    label: string;
    children: ReactNode;
}) {
    return (
        <Group gap="sm" wrap="nowrap" align="flex-start">
            <ThemeIcon variant="light" color="gray" radius="md" size={32}>
                {icon}
            </ThemeIcon>
            <div>
                <Text fz="xs" c="dimmed">
                    {label}
                </Text>
                <Text fz="sm" fw={500}>
                    {children}
                </Text>
            </div>
        </Group>
    );
}

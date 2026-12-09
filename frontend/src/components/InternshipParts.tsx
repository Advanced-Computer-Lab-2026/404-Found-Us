import { Badge, Group, Progress, Stack, Text } from "@mantine/core";
import { DetailField, DetailGrid } from "./ui/RecordDetails.tsx";
import { formatDate } from "../utils/format.ts";
import {
    closingSoon,
    dateRange,
    deadlineText,
    semesterText,
    signUpOpen,
} from "../utils/internships.ts";
import type { InternshipPosting } from "../api/internships.ts";

// The pieces every internship page shares, built on the app's record parts,
// so students and staff see the same facts the same way.

/** Open, closing soon (3 days or less), closed, or full. */
export function PostingStatusBadge({ posting }: { posting: InternshipPosting }) {
    const left = posting.remainingSeats ?? posting.capacity;
    if (!signUpOpen(posting.signUpDeadline)) return <Badge color="gray">Sign-up closed</Badge>;
    if (left === 0) return <Badge color="red">Full</Badge>;
    if (closingSoon(posting.signUpDeadline))
        return <Badge color="orange">{deadlineText(posting.signUpDeadline)}</Badge>;
    return <Badge color="green">Open for sign-up</Badge>;
}

/**
 * Seats left, as a number and, for staff, a bar. Students see only the seats
 * left: the capacity would tell them how many others signed up.
 */
export function SeatsMeter({
    posting,
    forStudent = false,
}: {
    posting: InternshipPosting;
    forStudent?: boolean;
}) {
    const capacity = posting.capacity;
    const left = posting.remainingSeats ?? capacity;
    return (
        <Stack gap={6}>
            <Group gap={6} align="baseline">
                <Text fz={28} fw={700} lh={1}>
                    {left}
                </Text>
                <Text fz="sm" c="dimmed">
                    {forStudent
                        ? `seat${left === 1 ? "" : "s"} left`
                        : `of ${capacity} seat${capacity === 1 ? "" : "s"} left`}
                </Text>
            </Group>
            {!forStudent && (
                <Progress
                    value={capacity ? ((capacity - left) / capacity) * 100 : 0}
                    color={left === 0 ? "red" : "green"}
                    size="sm"
                    radius="xl"
                    aria-label={`${capacity - left} of ${capacity} seats taken`}
                />
            )}
        </Stack>
    );
}

/** The posting's facts, as the app's two-column record grid. */
export function PostingFacts({ posting }: { posting: InternshipPosting }) {
    return (
        <DetailGrid>
            <DetailField label="Supervisor">{posting.supervisorName}</DetailField>
            <DetailField label="Duration">
                {posting.durationWeeks} week{posting.durationWeeks === 1 ? "" : "s"}
            </DetailField>
            <DetailField label="Dates">{dateRange(posting.startDate, posting.endDate)}</DetailField>
            <DetailField label="Sign-up deadline">{formatDate(posting.signUpDeadline)}</DetailField>
            <DetailField label="Eligible majors">{posting.eligibleMajors.join(", ")}</DetailField>
            <DetailField label="Eligible semesters">
                {semesterText(posting.eligibleSemesters)}
            </DetailField>
        </DetailGrid>
    );
}

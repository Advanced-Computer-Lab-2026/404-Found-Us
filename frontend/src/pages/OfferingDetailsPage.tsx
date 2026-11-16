import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router";

import {
    Text,
    Group,
    Button,
    Table,
    Badge,
    Stack,
    Box,
    Switch,
    SimpleGrid,
    ThemeIcon,
    Tooltip,
    Pagination,
} from "@mantine/core";

import {
    IconTrash,
    IconEdit,
    IconBook,
    IconCalendar,
    IconClock,
    IconMapPin,
} from "@tabler/icons-react";

import {
    EmptyState,
    ErrorState,
    LoadingState,
    Panel,
    PageBack,
    PageStack,
    RecordRow,
    SectionLabel,
    TableFrame,
} from "../components/ui/index.tsx";
import { sessionTypeColor, statusColor } from "../components/ui/status.ts";

import {
    getOffering,
    deleteOffering,
    setPublishStatus,
    type CourseOffering,
} from "../api/offerings";
import { getCourse, type Course } from "../api/courses";
import { getTerm, type Term } from "../api/terms";

import { getInstructors, type UserRow } from "../api/students";

const SLOTS_PER_PAGE = 10;

export default function OfferingDetailsPage() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [offering, setOffering] = useState<CourseOffering | null>(null);
    const [course, setCourse] = useState<Course | null>(null);
    const [term, setTerm] = useState<Term | null>(null);
    const [instructors, setInstructors] = useState<UserRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [publishLoading, setPublishLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [slotsPage, setSlotsPage] = useState(1);

    const fetchOffering = useCallback(async () => {
        if (!id) return;

        try {
            setError(null);
            const data = await getOffering(id);
            setOffering(data);
            setSlotsPage(1);

            const users = await getInstructors();
            setInstructors(users);

            // Resolve Course and Term in parallel
            const [courseData, termData] = await Promise.all([
                getCourse(data.course),
                getTerm(data.term),
            ]);
            setCourse(courseData);
            setTerm(termData);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to load offering details");
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void fetchOffering();
    }, [fetchOffering]);

    const handlePublishToggle = async (value: boolean) => {
        if (!id) return;

        setPublishLoading(true);
        setError(null);

        try {
            await setPublishStatus(id, value);
            await fetchOffering();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to update publish status");
        } finally {
            setPublishLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!id) return;

        setDeleteLoading(true);
        setError(null);

        try {
            await deleteOffering(id);
            navigate("/course-offerings");
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to delete offering");
            setDeleteLoading(false);
        }
    };

    if (loading) {
        return (
            <PageStack>
                <LoadingState label="Loading course offering…" />
            </PageStack>
        );
    }

    if (error && !offering) {
        return (
            <PageStack>
                <PageBack to="/course-offerings" label="Back" />

                <ErrorState message={error} onRetry={() => void fetchOffering()} />
            </PageStack>
        );
    }

    if (!offering) {
        return (
            <PageStack>
                <PageBack to="/course-offerings" label="Back" />
                <EmptyState
                    title="Course offering not found"
                    description="This course offering may have been deleted or is no longer available."
                    icon={IconBook}
                    action={
                        <Button variant="default" onClick={() => navigate("/course-offerings")}>
                            Back to Course Offerings
                        </Button>
                    }
                />
            </PageStack>
        );
    }

    const totalSlotPages = Math.max(1, Math.ceil(offering.slots.length / SLOTS_PER_PAGE));
    const visibleSlots = offering.slots.slice(
        (slotsPage - 1) * SLOTS_PER_PAGE,
        slotsPage * SLOTS_PER_PAGE,
    );
    const showingSlotsFrom = (slotsPage - 1) * SLOTS_PER_PAGE + 1;
    const showingSlotsTo = Math.min(slotsPage * SLOTS_PER_PAGE, offering.slots.length);

    return (
        <PageStack>
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                <PageBack to="/course-offerings" label="Back" />

                <Group gap="sm" wrap="wrap">
                    <Button
                        variant="light"
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        loading={deleteLoading}
                        onClick={() => {
                            if (confirm("Are you sure you want to delete this course offering?")) {
                                void handleDelete();
                            }
                        }}
                    >
                        Delete
                    </Button>

                    <Button
                        color="brand"
                        leftSection={<IconEdit size={16} />}
                        onClick={() => navigate(`/course-offerings/${offering._id}/edit`)}
                    >
                        Edit Offering
                    </Button>
                </Group>
            </Group>

            {error && (
                <ErrorState
                    message={error}
                    onRetry={() => {
                        setError(null);
                        void fetchOffering();
                    }}
                />
            )}

            {/* GENERAL DETAILS */}

            <Panel
                title="General Information"
                description="Course, term, instructors, and eligible groups"
                actions={
                    <Group gap="sm" align="center">
                        <Stack gap={4} align="flex-start">
                            <Text size="sm" fw={600}>
                                Publication status
                            </Text>
                            <Badge
                                variant="light"
                                color={statusColor(offering.isPublished ? "Published" : "Draft")}
                            >
                                {offering.isPublished ? "Published" : "Draft"}
                            </Badge>
                        </Stack>
                        <Switch
                            checked={offering.isPublished}
                            onChange={(event) => handlePublishToggle(event.currentTarget.checked)}
                            disabled={publishLoading}
                            size="sm"
                        />
                    </Group>
                }
            >
                <Stack gap="md">
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <RecordRow>
                            <Group gap="sm">
                                <ThemeIcon size={34} radius="md" variant="light" color="brand">
                                    <IconBook size={18} />
                                </ThemeIcon>

                                <Box style={{ minWidth: 0 }}>
                                    <Text size="xs" c="dimmed" fw={500}>
                                        Course
                                    </Text>

                                    <Text fw={600} size="sm">
                                        {course
                                            ? `${course.courseCode} — ${course.courseName}`
                                            : "Course unavailable"}
                                    </Text>
                                </Box>
                            </Group>
                        </RecordRow>

                        <RecordRow>
                            <Group gap="sm">
                                <ThemeIcon size={34} radius="md" variant="light" color="brand">
                                    <IconCalendar size={18} />
                                </ThemeIcon>

                                <Box style={{ minWidth: 0 }}>
                                    <Text size="xs" c="dimmed" fw={500}>
                                        Academic Term
                                    </Text>

                                    <Text fw={600} size="sm">
                                        {term
                                            ? `${term.name} (${term.academicYear})`
                                            : "Term unavailable"}
                                    </Text>
                                </Box>
                            </Group>
                        </RecordRow>
                    </SimpleGrid>

                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <Box>
                            <SectionLabel>Assigned instructors</SectionLabel>

                            {offering.assignedInstructors?.length ? (
                                <Group gap={6}>
                                    {offering.assignedInstructors.map((instructorId, index) => {
                                        const instructor = instructors.find(
                                            (u) => u.id === instructorId,
                                        );
                                        return (
                                            <Badge
                                                key={`${instructorId}-${index}`}
                                                variant="light"
                                                color="gray"
                                                size="md"
                                            >
                                                {instructor ? instructor.fullName : instructorId}
                                            </Badge>
                                        );
                                    })}
                                </Group>
                            ) : (
                                <Text size="sm" c="dimmed">
                                    No instructors assigned.
                                </Text>
                            )}
                        </Box>

                        <Box>
                            <SectionLabel>Eligible groups</SectionLabel>

                            {offering.eligibleGroups?.length ? (
                                <Group gap={6}>
                                    {offering.eligibleGroups.map((group, index) => (
                                        <Badge
                                            key={`${group}-${index}`}
                                            variant="light"
                                            color="gray"
                                            size="md"
                                        >
                                            {group}
                                        </Badge>
                                    ))}
                                </Group>
                            ) : (
                                <Text size="sm" c="dimmed">
                                    No eligible groups specified.
                                </Text>
                            )}
                        </Box>
                    </SimpleGrid>
                </Stack>
            </Panel>

            {/* SLOTS */}

            <Panel
                flush
                title="Scheduled Slots"
                description={`Lecture, tutorial, and lab groups belonging to this offering · ${offering.slots.length} ${offering.slots.length === 1 ? "slot" : "slots"}`}
            >
                {offering.slots.length === 0 ? (
                    <EmptyState
                        title="No slots scheduled"
                        description="This offering does not have any lecture, tutorial, or lab slots."
                        icon={IconCalendar}
                    />
                ) : (
                    <TableFrame>
                        <Table
                            className="ui-table"
                            verticalSpacing="md"
                            horizontalSpacing="md"
                            highlightOnHover
                            miw={850}
                        >
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th ta="center">Type</Table.Th>

                                    <Table.Th ta="center">Group</Table.Th>

                                    <Table.Th ta="center">Day</Table.Th>

                                    <Table.Th ta="center">Time</Table.Th>

                                    <Table.Th ta="center">Room</Table.Th>

                                    <Table.Th ta="center">Capacity</Table.Th>

                                    <Table.Th ta="center">Assigned</Table.Th>

                                    <Table.Th ta="center">Remaining</Table.Th>
                                </Table.Tr>
                            </Table.Thead>

                            <Table.Tbody>
                                {visibleSlots.map((slot) => {
                                    const remaining =
                                        slot.remainingCapacity ??
                                        slot.maxCapacity - slot.assignedCount;

                                    const isFull = remaining <= 0;

                                    return (
                                        <Table.Tr key={slot.id}>
                                            <Table.Td ta="center">
                                                <Badge
                                                    variant="light"
                                                    color={sessionTypeColor(slot.type)}
                                                >
                                                    {slot.type}
                                                </Badge>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Text fw={600}>{slot.groupNumber}</Text>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Group gap={6} wrap="nowrap" justify="center">
                                                    <IconCalendar size={15} />

                                                    <Text size="sm">{slot.day}</Text>
                                                </Group>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Group gap={6} wrap="nowrap" justify="center">
                                                    <IconClock size={15} />

                                                    <Text size="sm">
                                                        {slot.startTime} - {slot.endTime}
                                                    </Text>
                                                </Group>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Group gap={6} wrap="nowrap" justify="center">
                                                    <IconMapPin size={15} />

                                                    <Text size="sm">{slot.room}</Text>
                                                </Group>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Text fw={600}>{slot.maxCapacity}</Text>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Text fw={600}>{slot.assignedCount}</Text>
                                            </Table.Td>

                                            <Table.Td ta="center">
                                                <Tooltip
                                                    label={
                                                        isFull
                                                            ? "No remaining capacity"
                                                            : `${remaining} seats available`
                                                    }
                                                >
                                                    <Badge
                                                        color={
                                                            isFull
                                                                ? "red"
                                                                : remaining <= 5
                                                                  ? "orange"
                                                                  : "green"
                                                        }
                                                        variant="light"
                                                    >
                                                        {remaining}
                                                    </Badge>
                                                </Tooltip>
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                )}

                {offering.slots.length > SLOTS_PER_PAGE && (
                    <Group justify="space-between" px={20} py={12} gap={12} wrap="wrap">
                        <Text size="sm" c="dimmed">
                            Showing {showingSlotsFrom}–{showingSlotsTo} of {offering.slots.length}
                        </Text>
                        <Pagination
                            total={totalSlotPages}
                            value={slotsPage}
                            onChange={setSlotsPage}
                        />
                    </Group>
                )}
            </Panel>
        </PageStack>
    );
}

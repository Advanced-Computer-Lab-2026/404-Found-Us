import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router";

import {
    Paper,
    Title,
    Text,
    Group,
    Button,
    Table,
    Badge,
    Stack,
    Box,
    Divider,
    Switch,
    Alert,
    Loader,
    SimpleGrid,
    ThemeIcon,
    ScrollArea,
    Center,
    Tooltip,
    Pagination,
    Modal,
} from "@mantine/core";

import {
    IconTrash,
    IconEdit,
    IconArrowLeft,
    IconBook,
    IconCalendar,
    IconUsers,
    IconClock,
    IconMapPin,
    IconAlertCircle,
    IconUser,
} from "@tabler/icons-react";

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
    const [deleteOpened, setDeleteOpened] = useState(false);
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
        const timer = window.setTimeout(() => void fetchOffering(), 0);
        return () => window.clearTimeout(timer);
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
            setDeleteOpened(false);
            navigate("/course-offerings");
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to delete offering");
            setDeleteLoading(false);
        }
    };

    if (loading) {
        return (
            <Center py={80}>
                <Stack align="center" gap="sm">
                    <Loader size="md" />
                    <Text size="sm" c="dimmed">
                        Loading course offering...
                    </Text>
                </Stack>
            </Center>
        );
    }

    if (error && !offering) {
        return (
            <Stack gap="md">
                <Button
                    variant="subtle"
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate("/course-offerings")}
                    w="fit-content"
                >
                    Back to Course Offerings
                </Button>

                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Unable to load course offering"
                >
                    {error}
                </Alert>

                <Button variant="light" onClick={fetchOffering} w="fit-content">
                    Retry
                </Button>
            </Stack>
        );
    }

    if (!offering) {
        return (
            <Stack align="center" py={80}>
                <ThemeIcon size={56} radius="xl" variant="light" color="gray">
                    <IconBook size={28} />
                </ThemeIcon>

                <Title order={3}>Course offering not found</Title>

                <Text c="dimmed">
                    This course offering may have been deleted or is no longer available.
                </Text>

                <Button
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate("/course-offerings")}
                >
                    Back to Course Offerings
                </Button>
            </Stack>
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
        <Stack gap="lg">
            {/* ================= HEADER ================= */}

            <Group justify="space-between" wrap="wrap" gap="sm">
                <Button
                    variant="subtle"
                    size="sm"
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate("/course-offerings")}
                >
                    Back to Course Offerings
                </Button>

                <Group gap="sm">
                    <Button
                        variant="light"
                        color="red"
                        size="sm"
                        w={160}
                        leftSection={<IconTrash size={16} />}
                        loading={deleteLoading}
                        onClick={() => setDeleteOpened(true)}
                    >
                        Delete
                    </Button>

                    <Button
                        size="sm"
                        w={160}
                        leftSection={<IconEdit size={16} />}
                        onClick={() => navigate(`/course-offerings/${offering._id}/edit`)}
                    >
                        Edit Offering
                    </Button>
                </Group>
            </Group>

            {/* ================= ERROR ================= */}

            {error && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Something went wrong"
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            {/* ================= GENERAL DETAILS ================= */}

            <Paper withBorder radius="lg" p="md">
                <Stack gap="md">
                    <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                        <Box>
                            <Title order={4}>General Information</Title>

                            <Text size="sm" c="dimmed">
                                Course, term, instructors, and eligible groups
                            </Text>
                        </Box>

                        <Group gap="sm" align="center">
                            <Stack gap={4} align="flex-start">
                                <Text size="sm" fw={600}>Publication status</Text>
                                <Badge
                                    variant="light"
                                    color={offering.isPublished ? "green" : "gray"}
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
                    </Group>

                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <Paper withBorder radius="md" p="sm">
                            <Group gap="sm">
                                <ThemeIcon size={34} radius="md" variant="light" color="blue">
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
                        </Paper>

                        <Paper withBorder radius="md" p="sm">
                            <Group gap="sm">
                                <ThemeIcon size={34} radius="md" variant="light" color="violet">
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
                        </Paper>

                    </SimpleGrid>

                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <Box>
                            <Group gap={6} mb={6}>
                                <IconUser size={16} />
                                <Text size="sm" fw={600}>Assigned Instructors</Text>
                            </Group>

                            {offering.assignedInstructors?.length ? (
                                <Group gap={6}>
                                    {offering.assignedInstructors.map((instructorId, index) => {
                                        const instructor = instructors.find((u) => u.id === instructorId);
                                        return (
                                            <Badge key={`${instructorId}-${index}`} variant="light" size="md">
                                                {instructor ? instructor.fullName : instructorId}
                                            </Badge>
                                        );
                                    })}
                                </Group>
                            ) : (
                                <Text size="sm" c="dimmed">No instructors assigned.</Text>
                            )}
                        </Box>

                        <Box>
                            <Group gap={6} mb={6}>
                                <IconUsers size={16} />
                                <Text size="sm" fw={600}>Eligible Groups</Text>
                            </Group>

                            {offering.eligibleGroups?.length ? (
                                <Group gap={6}>
                                    {offering.eligibleGroups.map((group, index) => (
                                        <Badge key={`${group}-${index}`} variant="outline" size="md">
                                            {group}
                                        </Badge>
                                    ))}
                                </Group>
                            ) : (
                                <Text size="sm" c="dimmed">No eligible groups specified.</Text>
                            )}
                        </Box>
                    </SimpleGrid>
                </Stack>
            </Paper>

            {/* ================= SLOTS ================= */}

            <Paper withBorder radius="lg" p="lg">
                <Stack gap="lg">
                    <Group justify="space-between">
                        <Box>
                            <Title order={4}>Scheduled Slots</Title>

                            <Text size="sm" c="dimmed" mt={2}>
                                Lecture, tutorial, and lab groups belonging to this offering.
                            </Text>
                        </Box>

                        <Badge variant="light" size="lg">
                            {offering.slots.length} {offering.slots.length === 1 ? "slot" : "slots"}
                        </Badge>
                    </Group>

                    <Divider />

                    {offering.slots.length === 0 ? (
                        <Stack align="center" py="xl" gap="xs">
                            <ThemeIcon size={48} radius="xl" variant="light" color="gray">
                                <IconCalendar size={24} />
                            </ThemeIcon>

                            <Text fw={600}>No slots scheduled</Text>

                            <Text size="sm" c="dimmed">
                                This offering does not have any lecture, tutorial, or lab slots.
                            </Text>
                        </Stack>
                    ) : (
                        <ScrollArea>
                            <Table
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
                                                        color={
                                                            slot.type === "Lecture"
                                                                ? "blue"
                                                                : slot.type === "Tutorial"
                                                                  ? "violet"
                                                                  : "orange"
                                                        }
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
                                                                      ? "yellow"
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
                        </ScrollArea>
                    )}

                    {offering.slots.length > SLOTS_PER_PAGE && (
                        <Group
                            justify="center"
                            pt="md"
                            style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
                        >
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
                </Stack>
            </Paper>

            <Modal
                opened={deleteOpened}
                onClose={() => !deleteLoading && setDeleteOpened(false)}
                title="Delete this course offering?"
                closeOnClickOutside={!deleteLoading}
                closeOnEscape={!deleteLoading}
            >
                <Stack gap="lg">
                    <Text size="sm">
                        This removes the offering and its scheduled slots. This action cannot be undone.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={deleteLoading}
                            onClick={() => setDeleteOpened(false)}
                        >
                            Keep offering
                        </Button>
                        <Button color="red" loading={deleteLoading} onClick={() => void handleDelete()}>
                            Delete offering
                        </Button>
                    </Group>
                </Stack>
            </Modal>

        </Stack>
    );
}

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
    ActionIcon,
    SimpleGrid,
    ThemeIcon,
    Card,
    ScrollArea,
    Center,
    Tooltip,
} from "@mantine/core";

import {
    IconTrash,
    IconEdit,
    IconX,
    IconArrowLeft,
    IconBook,
    IconCalendar,
    IconUsers,
    IconClock,
    IconMapPin,
    IconAlertCircle,
    IconCheck,
    IconUser,
} from "@tabler/icons-react";

import {
    getOffering,
    updateOffering,
    deleteOffering,
    setPublishStatus,
    type CourseOffering,
} from "../api/offerings";
import { getCourse, type Course } from "../api/courses";
import { getTerm, type Term } from "../api/terms";

import OfferingForm from "../components/offerings/OfferingForm";

export default function OfferingDetailsPage() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [offering, setOffering] = useState<CourseOffering | null>(null);
    const [course, setCourse] = useState<Course | null>(null);
    const [term, setTerm] = useState<Term | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [isEditing, setIsEditing] = useState(false);
    const [saveLoading, setSaveLoading] = useState(false);
    const [publishLoading, setPublishLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);

    const fetchOffering = useCallback(async () => {
        if (!id) return;

        try {
            setError(null);
            const data = await getOffering(id);
            setOffering(data);

            // Resolve Course and Term in parallel
            const [courseData, termData] = await Promise.all([
                getCourse(data.course),
                getTerm(data.term),
            ]);
            setCourse(courseData);
            setTerm(termData);
        } catch (err: unknown) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to load offering details"
            );
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void fetchOffering();
    }, [fetchOffering]);

    const handleSave = async (
        data: Omit<CourseOffering, "_id">
    ) => {
        if (!id) return;

        setSaveLoading(true);
        setError(null);

        try {
            await updateOffering(id, data);
            await fetchOffering();
            setIsEditing(false);
        } catch (err: unknown) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to update offering"
            );
        } finally {
            setSaveLoading(false);
        }
    };

    const handlePublishToggle = async (value: boolean) => {
        if (!id) return;

        setPublishLoading(true);
        setError(null);

        try {
            await setPublishStatus(id, value);
            await fetchOffering();
        } catch (err: unknown) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to update publish status"
            );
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
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to delete offering"
            );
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

                <Button
                    variant="light"
                    onClick={fetchOffering}
                    w="fit-content"
                >
                    Retry
                </Button>
            </Stack>
        );
    }

    if (!offering) {
        return (
            <Stack align="center" py={80}>
                <ThemeIcon
                    size={56}
                    radius="xl"
                    variant="light"
                    color="gray"
                >
                    <IconBook size={28} />
                </ThemeIcon>

                <Title order={3}>Course offering not found</Title>

                <Text c="dimmed">
                    This course offering may have been deleted or is no
                    longer available.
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

    return (
        <Stack gap="lg">

            {/* ================= HEADER ================= */}

            <Group
                justify="space-between"
                align="flex-start"
                wrap="wrap"
                gap="md"
            >
                <Stack gap={4}>
                    <Button
                        variant="subtle"
                        size="sm"
                        leftSection={<IconArrowLeft size={16} />}
                        onClick={() =>
                            navigate("/course-offerings")
                        }
                        px={0}
                        w="fit-content"
                    >
                        Course Offerings
                    </Button>

                    <Group gap="sm" align="center">
                        <ThemeIcon
                            size={42}
                            radius="md"
                            variant="light"
                            color="blue"
                        >
                            <IconBook size={22} />
                        </ThemeIcon>

                        <Box>
                            <Title order={2}>
                                Course Offering
                            </Title>

                            <Text size="sm" c="dimmed">
                                View and manage this course offering
                            </Text>
                        </Box>
                    </Group>
                </Stack>

                <Group gap="sm">
                    <Button
                        variant="light"
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        loading={deleteLoading}
                        onClick={() => {
                            if (
                                confirm(
                                    "Are you sure you want to delete this course offering?"
                                )
                            ) {
                                void handleDelete();
                            }
                        }}
                    >
                        Delete
                    </Button>

                    <Button
                        leftSection={
                            isEditing ? (
                                <IconX size={16} />
                            ) : (
                                <IconEdit size={16} />
                            )
                        }
                        onClick={() =>
                            setIsEditing((value) => !value)
                        }
                    >
                        {isEditing
                            ? "Cancel Editing"
                            : "Edit Offering"}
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

            {/* ================= STATUS ================= */}

            <Paper
                withBorder
                radius="lg"
                p="md"
            >
                <Group justify="space-between">
                    <Group gap="sm">
                        <ThemeIcon
                            size={38}
                            radius="md"
                            variant="light"
                            color={
                                offering.isPublished
                                    ? "green"
                                    : "gray"
                            }
                        >
                            {offering.isPublished ? (
                                <IconCheck size={20} />
                            ) : (
                                <IconAlertCircle size={20} />
                            )}
                        </ThemeIcon>

                        <Box>
                            <Text fw={600}>
                                Publication Status
                            </Text>

                            <Text size="xs" c="dimmed">
                                Control whether this offering is
                                available to the system
                            </Text>
                        </Box>
                    </Group>

                    <Group gap="sm">
                        <Badge
                            size="lg"
                            variant="light"
                            color={
                                offering.isPublished
                                    ? "green"
                                    : "gray"
                            }
                        >
                            {offering.isPublished
                                ? "Published"
                                : "Draft"}
                        </Badge>

                        <Switch
                            checked={offering.isPublished}
                            onChange={(event) =>
                                handlePublishToggle(
                                    event.currentTarget.checked
                                )
                            }
                            disabled={publishLoading}
                            size="md"
                        />
                    </Group>
                </Group>
            </Paper>

            {/* ================= GENERAL DETAILS ================= */}

            <Paper
                withBorder
                radius="lg"
                p="lg"
            >
                <Stack gap="lg">

                    <Box>
                        <Title order={4}>
                            General Information
                        </Title>

                        <Text size="sm" c="dimmed" mt={2}>
                            Basic information about this course
                            offering.
                        </Text>
                    </Box>

                    <SimpleGrid
                        cols={{ base: 1, sm: 2 }}
                        spacing="md"
                    >
                        <Card
                            withBorder
                            radius="md"
                            padding="md"
                        >
                            <Group gap="sm">
                                <ThemeIcon
                                    size={38}
                                    radius="md"
                                    variant="light"
                                    color="blue"
                                >
                                    <IconBook size={20} />
                                </ThemeIcon>

                                <Box style={{ minWidth: 0 }}>
                                    <Text
                                        size="xs"
                                        c="dimmed"
                                        fw={500}
                                    >
                                        Course
                                    </Text>

                                    <Text
                                        fw={600}
                                        size="sm"
                                        style={{
                                            wordBreak:
                                                "break-all",
                                        }}
                                    >
                                        {offering.course}
                                    </Text>
                                </Box>
                            </Group>
                        </Card>

                        <Card
                            withBorder
                            radius="md"
                            padding="md"
                        >
                            <Group gap="sm">
                                <ThemeIcon
                                    size={38}
                                    radius="md"
                                    variant="light"
                                    color="violet"
                                >
                                    <IconCalendar size={20} />
                                </ThemeIcon>

                                <Box style={{ minWidth: 0 }}>
                                    <Text
                                        size="xs"
                                        c="dimmed"
                                        fw={500}
                                    >
                                        Academic Term
                                    </Text>

                                    <Text
                                        fw={600}
                                        size="sm"
                                        style={{
                                            wordBreak:
                                                "break-all",
                                        }}
                                    >
                                        {offering.term}
                                    </Text>
                                </Box>
                            </Group>
                        </Card>
                    </SimpleGrid>

                    {/* INSTRUCTORS */}

                    <Box>
                        <Group gap="xs" mb="xs">
                            <IconUser size={18} />
                            <Text fw={600}>
                                Assigned Instructors
                            </Text>
                        </Group>

                        {offering.assignedInstructors?.length ? (
                            <Group gap="xs">
                                {offering.assignedInstructors.map(
                                    (instructor, index) => (
                                        <Badge
                                            key={`${instructor}-${index}`}
                                            variant="light"
                                            size="lg"
                                        >
                                            {instructor}
                                        </Badge>
                                    )
                                )}
                            </Group>
                        ) : (
                            <Text size="sm" c="dimmed">
                                No instructors assigned.
                            </Text>
                        )}
                    </Box>

                    {/* ELIGIBLE GROUPS */}

                    <Box>
                        <Group gap="xs" mb="xs">
                            <IconUsers size={18} />
                            <Text fw={600}>
                                Eligible Groups
                            </Text>
                        </Group>

                        {offering.eligibleGroups?.length ? (
                            <Group gap="xs">
                                {offering.eligibleGroups.map(
                                    (group, index) => (
                                        <Badge
                                            key={`${group}-${index}`}
                                            variant="outline"
                                            size="lg"
                                        >
                                            {group}
                                        </Badge>
                                    )
                                )}
                            </Group>
                        ) : (
                            <Text size="sm" c="dimmed">
                                No eligible groups specified.
                            </Text>
                        )}
                    </Box>
                </Stack>
            </Paper>

            {/* ================= SLOTS ================= */}

            <Paper
                withBorder
                radius="lg"
                p="lg"
            >
                <Stack gap="lg">

                    <Group justify="space-between">
                        <Box>
                            <Title order={4}>
                                Scheduled Slots
                            </Title>

                            <Text size="sm" c="dimmed" mt={2}>
                                Lecture, tutorial, and lab groups
                                belonging to this offering.
                            </Text>
                        </Box>

                        <Badge
                            variant="light"
                            size="lg"
                        >
                            {offering.slots.length}{" "}
                            {offering.slots.length === 1
                                ? "slot"
                                : "slots"}
                        </Badge>
                    </Group>

                    <Divider />

                    {offering.slots.length === 0 ? (
                        <Stack
                            align="center"
                            py="xl"
                            gap="xs"
                        >
                            <ThemeIcon
                                size={48}
                                radius="xl"
                                variant="light"
                                color="gray"
                            >
                                <IconCalendar size={24} />
                            </ThemeIcon>

                            <Text fw={600}>
                                No slots scheduled
                            </Text>

                            <Text
                                size="sm"
                                c="dimmed"
                            >
                                This offering does not have any
                                lecture, tutorial, or lab slots.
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
                                        <Table.Th>
                                            Type
                                        </Table.Th>

                                        <Table.Th>
                                            Group
                                        </Table.Th>

                                        <Table.Th>
                                            Day
                                        </Table.Th>

                                        <Table.Th>
                                            Time
                                        </Table.Th>

                                        <Table.Th>
                                            Room
                                        </Table.Th>

                                        <Table.Th>
                                            Capacity
                                        </Table.Th>

                                        <Table.Th>
                                            Assigned
                                        </Table.Th>

                                        <Table.Th>
                                            Remaining
                                        </Table.Th>
                                    </Table.Tr>
                                </Table.Thead>

                                <Table.Tbody>
                                    {offering.slots.map(
                                        (slot) => {
                                            const remaining =
        slot.remainingCapacity ??
        (slot.maxCapacity - slot.assignedCount);

                                            const isFull = remaining <= 0;

                                            return (
                                                <Table.Tr
                                                    key={
                                                        slot.id
                                                    }
                                                >
                                                    <Table.Td>
                                                        <Badge
                                                            variant="light"
                                                            color={
                                                                slot.type ===
                                                                "Lecture"
                                                                    ? "blue"
                                                                    : slot.type ===
                                                                        "Tutorial"
                                                                      ? "violet"
                                                                      : "orange"
                                                            }
                                                        >
                                                            {
                                                                slot.type
                                                            }
                                                        </Badge>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Text
                                                            fw={600}
                                                        >
                                                            {
                                                                slot.groupNumber
                                                            }
                                                        </Text>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Group
                                                            gap={
                                                                6
                                                            }
                                                            wrap="nowrap"
                                                        >
                                                            <IconCalendar
                                                                size={
                                                                    15
                                                                }
                                                            />

                                                            <Text
                                                                size="sm"
                                                            >
                                                                {
                                                                    slot.day
                                                                }
                                                            </Text>
                                                        </Group>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Group
                                                            gap={
                                                                6
                                                            }
                                                            wrap="nowrap"
                                                        >
                                                            <IconClock
                                                                size={
                                                                    15
                                                                }
                                                            />

                                                            <Text
                                                                size="sm"
                                                            >
                                                                {
                                                                    slot.startTime
                                                                }{" "}
                                                                -
                                                                {" "}
                                                                {
                                                                    slot.endTime
                                                                }
                                                            </Text>
                                                        </Group>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Group
                                                            gap={
                                                                6
                                                            }
                                                            wrap="nowrap"
                                                        >
                                                            <IconMapPin
                                                                size={
                                                                    15
                                                                }
                                                            />

                                                            <Text
                                                                size="sm"
                                                            >
                                                                {
                                                                    slot.room
                                                                }
                                                            </Text>
                                                        </Group>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Text
                                                            fw={600}
                                                        >
                                                            {
                                                                slot.maxCapacity
                                                            }
                                                        </Text>
                                                    </Table.Td>

                                                    <Table.Td>
                                                        <Text
                                                            fw={600}
                                                        >
                                                            {
                                                                slot.assignedCount
                                                            }
                                                        </Text>
                                                    </Table.Td>

                                                    <Table.Td>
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
                                                                        : remaining <=
                                                                            5
                                                                          ? "yellow"
                                                                          : "green"
                                                                }
                                                                variant="light"
                                                            >
                                                                {
                                                                    remaining
                                                                }
                                                            </Badge>
                                                        </Tooltip>
                                                    </Table.Td>
                                                </Table.Tr>
                                            );
                                        }
                                    )}
                                </Table.Tbody>
                            </Table>
                        </ScrollArea>
                    )}
                </Stack>
            </Paper>

            {/* ================= EDIT ================= */}

            {isEditing && (
                <Paper
                    withBorder
                    radius="lg"
                    p="lg"
                >
                    <Stack gap="lg">
                        <Box>
                            <Title order={4}>
                                Edit Course Offering
                            </Title>

                            <Text
                                size="sm"
                                c="dimmed"
                                mt={2}
                            >
                                Update the offering information
                                and scheduled slots below.
                            </Text>
                        </Box>

                        <Divider />

                        <OfferingForm
                            initialData={offering}
                            onSubmit={handleSave}
                            isLoading={saveLoading}
                        />
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}
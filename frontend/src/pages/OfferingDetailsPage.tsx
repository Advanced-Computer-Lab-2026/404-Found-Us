import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router";

import {
    ActionIcon,
    Title,
    Text,
    Group,
    Button,
    Table,
    Badge,
    Stack,
    Divider,
    Switch,
    Alert,
    ThemeIcon,
    ScrollArea,
    Tooltip,
    Modal,
    Tabs,
} from "@mantine/core";

import {
    IconTrash,
    IconEdit,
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
    type CourseOfferingSlot,
} from "../api/offerings";
import { getCourse, type Course } from "../api/courses";
import { getTerm, type Term } from "../api/terms";

import { getInstructors, type UserRow } from "../api/students";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { PageFooter, pageSummary } from "../components/ui/Paged.tsx";

const SLOTS_PER_PAGE = 10;

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"] as const;
type SlotType = (typeof SLOT_TYPES)[number];
type DetailRow = { slot: CourseOfferingSlot; title: string; subtitle: string };

// "Tutorials 1–8" for a consecutive run, otherwise "Tutorials 1, 3, 4".
// Same wording as the lecture rows in OfferingForm.
function formatTutorialList(numbers: number[]): string {
    const first = numbers[0];
    const last = numbers[numbers.length - 1];
    if (first === undefined || last === undefined) return "No tutorials";
    if (numbers.length === 1) return `Tutorial ${first}`;
    const consecutive = last - first + 1 === numbers.length;
    return `Tutorials ${consecutive ? `${first}–${last}` : numbers.join(", ")}`;
}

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
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [slotsPage, setSlotsPage] = useState(1);
    const [slotTab, setSlotTab] = useState<SlotType | null>(null);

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
            showSuccess(value ? "Offering published" : "Offering unpublished");
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to update publish status");
        } finally {
            setPublishLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!id) return;

        setDeleteLoading(true);
        setDeleteError(null);

        try {
            await deleteOffering(id);
            showSuccess("Offering deleted");
            navigate("/course-offerings", { replace: true });
        } catch (err: unknown) {
            // Keep the dialog open and say why, e.g. students are still assigned (Req 26).
            setDeleteError(
                err instanceof Error ? err.message : "The offering could not be deleted.",
            );
            setDeleteLoading(false);
        }
    };

    if (loading) {
        return <LoadingState label="Loading course offering" />;
    }

    if (error && !offering) {
        return <ErrorState message={error} onRetry={() => void fetchOffering()} />;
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
            </Stack>
        );
    }

    // One row per slot, labelled like the edit form: "Lecture 1 / Group 1 · Tutorials 1–8"
    // and "Tutorial 1 / Group 1 · T2" (the 1st weekly session of tutorial group T2). Built from the nested groups, which know each
    // slot's lecture group and tutorial; the flat slots list is only a fallback.
    const rowsByType: Record<SlotType, DetailRow[]> = { Lecture: [], Tutorial: [], Lab: [] };
    if (offering.groups?.length) {
        for (const group of offering.groups) {
            const tutorialRange = formatTutorialList(
                group.tutorials.map((tutorial) => tutorial.tutorialNumber).sort((a, b) => a - b),
            );
            group.lectureSlots.forEach((slot, index) =>
                rowsByType.Lecture.push({
                    slot,
                    // A lone lecture needs no number.
                    title: group.lectureSlots.length > 1 ? `Lecture ${index + 1}` : "Lecture",
                    subtitle: `Group ${group.groupNumber} · ${tutorialRange}`,
                }),
            );
            for (const tutorial of group.tutorials) {
                tutorial.tutorialSlots.forEach((slot, index) =>
                    rowsByType.Tutorial.push({
                        slot,
                        title: tutorial.tutorialSlots.length > 1 ? `Tutorial ${index + 1}` : "Tutorial",
                        subtitle: `Group ${group.groupNumber} · T${tutorial.tutorialNumber}`,
                    }),
                );
                tutorial.labSlots.forEach((slot, index) =>
                    rowsByType.Lab.push({
                        slot,
                        title: tutorial.labSlots.length > 1 ? `Lab ${index + 1}` : "Lab",
                        subtitle: `Group ${group.groupNumber} · T${tutorial.tutorialNumber}`,
                    }),
                );
            }
        }
    } else {
        for (const slot of offering.slots) {
            rowsByType[slot.type].push({
                slot,
                title: `${slot.type === "Lecture" ? "Group" : "Tutorial"} ${slot.groupNumber}`,
                subtitle: "",
            });
        }
    }

    // Open the first tab that has slots until the user picks one.
    const activeTab: SlotType =
        slotTab ?? SLOT_TYPES.find((type) => rowsByType[type].length > 0) ?? "Lecture";
    const activeRows = rowsByType[activeTab];
    const totalSlotPages = Math.max(1, Math.ceil(activeRows.length / SLOTS_PER_PAGE));
    const visibleRows = activeRows.slice(
        (slotsPage - 1) * SLOTS_PER_PAGE,
        slotsPage * SLOTS_PER_PAGE,
    );
    const showingSlotsFrom = (slotsPage - 1) * SLOTS_PER_PAGE + 1;
    const showingSlotsTo = Math.min(slotsPage * SLOTS_PER_PAGE, activeRows.length);

    return (
        <Stack gap="lg">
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

            {/* Header on the page background (no card): title row with the delete and edit
                buttons, then the details and publish switch on one wrapping line. */}
            <Stack gap="sm">
                {/* Buttons stay on the title's row; a long title wraps instead of pushing them down. */}
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
                    <Group gap="sm" align="center" wrap="wrap" style={{ flex: 1, minWidth: 0 }}>
                        <Title order={2}>{course?.courseName ?? "Course unavailable"}</Title>
                        {course?.courseCode && (
                            <Badge variant="light" radius="sm" size="lg">
                                {course.courseCode}
                            </Badge>
                        )}
                    </Group>

                    <Group gap="xs" wrap="nowrap" align="center">
                        <ActionIcon
                            aria-label="Delete offering"
                            title="Delete offering"
                            variant="light"
                            color="red"
                            size={36}
                            loading={deleteLoading}
                            onClick={() => setConfirmDelete(true)}
                        >
                            <IconTrash size={18} />
                        </ActionIcon>
                        <ActionIcon
                            aria-label="Edit offering"
                            title="Edit offering"
                            variant="filled"
                            size={36}
                            onClick={() => navigate(`/course-offerings/${offering._id}/edit`)}
                        >
                            <IconEdit size={18} />
                        </ActionIcon>
                    </Group>
                </Group>

                {/* Second row: details on the left, the publish switch (small faint label)
                        on the right, under the buttons. */}
                <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
                    <Group gap="md" wrap="wrap" align="center" style={{ flex: 1, minWidth: 0 }}>
                        <Group gap={6} wrap="wrap">
                            <IconCalendar size={16} color="var(--mantine-color-dimmed)" />
                            <Text size="sm" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                Term
                            </Text>
                            <Text size="sm" fw={500}>
                                {term ? `${term.name} (${term.academicYear})` : "Unavailable"}
                            </Text>
                        </Group>

                        <Divider orientation="vertical" visibleFrom="sm" />

                        <Group gap={6} wrap="wrap">
                            <IconUser size={16} color="var(--mantine-color-dimmed)" />
                            <Text size="sm" c="dimmed">
                                Instructors
                            </Text>
                            {offering.assignedInstructors?.length ? (
                                offering.assignedInstructors.map((instructorId, index) => {
                                    const instructor = instructors.find(
                                        (u) => u.id === instructorId,
                                    );
                                    return (
                                        <Badge
                                            key={`${instructorId}-${index}`}
                                            variant="light"
                                            size="sm"
                                        >
                                            {instructor ? instructor.fullName : instructorId}
                                        </Badge>
                                    );
                                })
                            ) : (
                                <Text size="sm" fw={500}>
                                    None
                                </Text>
                            )}
                        </Group>

                        <Divider orientation="vertical" visibleFrom="sm" />

                        <Group gap={6} wrap="wrap">
                            <IconUsers size={16} color="var(--mantine-color-dimmed)" />
                            <Text size="sm" c="dimmed">
                                Eligible
                            </Text>
                            {offering.eligibleGroups?.length ? (
                                offering.eligibleGroups.map(([major, semester], index) => (
                                    <Badge
                                        key={`${major}-${semester}-${index}`}
                                        variant="outline"
                                        size="sm"
                                    >
                                        {major} · Sem {semester}
                                    </Badge>
                                ))
                            ) : (
                                <Text size="sm" fw={500}>
                                    None
                                </Text>
                            )}
                        </Group>
                    </Group>

                    <Group gap={8} wrap="nowrap" align="center">
                        <Text fz={13} c="dimmed" lh={1}>
                            {offering.isPublished ? "Published" : "Unpublished"}
                        </Text>
                        <Switch
                            aria-label={
                                offering.isPublished ? "Unpublish offering" : "Publish offering"
                            }
                            color="green"
                            checked={offering.isPublished}
                            onChange={(event) => handlePublishToggle(event.currentTarget.checked)}
                            disabled={publishLoading}
                            size="sm"
                        />
                    </Group>
                </Group>
            </Stack>

            {/* ================= SLOTS ================= */}

            <Stack gap="lg">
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
                    <>
                        {/* One tab per session type, like the edit form; the table below shows the open tab. */}
                        <Tabs
                            value={activeTab}
                            onChange={(value) => {
                                if (!value) return;
                                setSlotTab(value as SlotType);
                                setSlotsPage(1);
                            }}
                        >
                            <Tabs.List aria-label="Slot types">
                                {SLOT_TYPES.map((type) => (
                                    <Tabs.Tab key={type} value={type}>
                                        {type}s ({rowsByType[type].length})
                                    </Tabs.Tab>
                                ))}
                            </Tabs.List>
                        </Tabs>

                        {activeRows.length === 0 ? (
                            <Stack align="center" py="xl" gap="xs">
                                <ThemeIcon size={48} radius="xl" variant="light" color="gray">
                                    <IconCalendar size={24} />
                                </ThemeIcon>
                                <Text fw={600}>No {activeTab.toLowerCase()} slots scheduled</Text>
                                <Text size="sm" c="dimmed" ta="center">
                                    This offering does not have any {activeTab.toLowerCase()} slots.
                                </Text>
                            </Stack>
                        ) : (
                            <ScrollArea>
                                <Table
                                    verticalSpacing="md"
                                    horizontalSpacing="md"
                                    highlightOnHover
                                    miw={760}
                                >
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>
                                                {activeTab === "Lecture" ? "Lecture" : "Tutorial"}
                                            </Table.Th>

                                            <Table.Th ta="center">Day</Table.Th>

                                            <Table.Th ta="center">Time</Table.Th>

                                            <Table.Th ta="center">Room</Table.Th>

                                            <Table.Th ta="center">Capacity</Table.Th>

                                            <Table.Th ta="center">Assigned</Table.Th>

                                            <Table.Th ta="center">Remaining</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>

                                    <Table.Tbody>
                                        {visibleRows.map(({ slot, title, subtitle }) => {
                                            const remaining =
                                                slot.remainingCapacity ??
                                                slot.maxCapacity - slot.assignedCount;

                                            const isFull = remaining <= 0;

                                            return (
                                                <Table.Tr key={slot.id}>
                                                    <Table.Td>
                                                        <Text size="sm" fw={600}>
                                                            {title}
                                                        </Text>
                                                        {subtitle && (
                                                            <Text size="xs" c="dimmed">
                                                                {subtitle}
                                                            </Text>
                                                        )}
                                                    </Table.Td>

                                                    <Table.Td ta="center">
                                                        <Group
                                                            gap={6}
                                                            wrap="nowrap"
                                                            justify="center"
                                                        >
                                                            <IconCalendar size={15} />

                                                            <Text size="sm">{slot.day}</Text>
                                                        </Group>
                                                    </Table.Td>

                                                    <Table.Td ta="center">
                                                        <Group
                                                            gap={6}
                                                            wrap="nowrap"
                                                            justify="center"
                                                        >
                                                            <IconClock size={15} />

                                                            <Text size="sm">
                                                                {slot.startTime} - {slot.endTime}
                                                            </Text>
                                                        </Group>
                                                    </Table.Td>

                                                    <Table.Td ta="center">
                                                        <Group
                                                            gap={6}
                                                            wrap="nowrap"
                                                            justify="center"
                                                        >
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
                            </ScrollArea>
                        )}
                    </>
                )}

                {activeRows.length > SLOTS_PER_PAGE && (
                    // Same footer as every other table: summary left, pages right.
                    <PageFooter
                        summary={pageSummary(
                            showingSlotsFrom - 1,
                            showingSlotsTo - showingSlotsFrom + 1,
                            activeRows.length,
                            "slot",
                        )}
                        page={slotsPage}
                        pages={totalSlotPages}
                        onChange={setSlotsPage}
                    />
                )}
            </Stack>

            <Modal
                opened={confirmDelete}
                onClose={() => {
                    if (deleteLoading) return;
                    setConfirmDelete(false);
                    setDeleteError(null);
                }}
                title={
                    deleteError ? "This offering can't be deleted" : "Delete this course offering?"
                }
                size="sm"
            >
                <Stack gap={16}>
                    {deleteError ? (
                        <Alert color="red" icon={<IconAlertCircle size={18} />}>
                            {deleteError}
                        </Alert>
                    ) : (
                        <Text fz="sm">
                            The offering and all of its slots will be deleted. This cannot be
                            undone.
                        </Text>
                    )}
                    <Group justify="flex-end" gap={8}>
                        <Button
                            variant="default"
                            disabled={deleteLoading}
                            onClick={() => {
                                setConfirmDelete(false);
                                setDeleteError(null);
                            }}
                        >
                            {deleteError ? "Close" : "Cancel"}
                        </Button>
                        {!deleteError && (
                            <Button
                                color="red"
                                loading={deleteLoading}
                                onClick={() => void handleDelete()}
                            >
                                Delete offering
                            </Button>
                        )}
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}

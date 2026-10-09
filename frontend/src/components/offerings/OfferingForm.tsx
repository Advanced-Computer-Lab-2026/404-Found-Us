import { useEffect, useState } from "react";
import {
    Alert,
    Box,
    Button,
    Divider,
    Group,
    Loader,
    NumberInput,
    Paper,
    Select,
    SimpleGrid,
    Stack,
    Text,
    TextInput,
    TagsInput,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconPlus,
    IconTrash,
} from "@tabler/icons-react";

import {
    listCourses,
    type Course,
} from "../../api/courses";

import {
    listTerms,
    type Term,
} from "../../api/terms";

import type { CourseOffering } from "../../api/offerings";

type OfferingFormData = Omit<CourseOffering, "_id">;

interface OfferingFormProps {
    initialData?: CourseOffering;
    onSubmit: (data: OfferingFormData) => Promise<void> | void;
    isLoading?: boolean;
}

type FormSlot = {
    id: string;
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    day:
        | "Saturday"
        | "Sunday"
        | "Monday"
        | "Tuesday"
        | "Wednesday"
        | "Thursday";
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
};

const DAYS = [
    "Saturday",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
];

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"];

function createSlot(): FormSlot {
    return {
        id: crypto.randomUUID().replace(/-/g, "").slice(0, 24),
        type: "Lecture",
        groupNumber: "",
        day: "Saturday",
        startTime: "",
        endTime: "",
        room: "",
        maxCapacity: 30,
        assignedCount: 0,
    };
}

export default function OfferingForm({
    initialData,
    onSubmit,
    isLoading = false,
}: OfferingFormProps) {
    const [courses, setCourses] = useState<Course[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);

    const [loadingOptions, setLoadingOptions] = useState(true);
    const [optionsError, setOptionsError] = useState<string | null>(null);

    const [course, setCourse] = useState(initialData?.course ?? "");
    const [term, setTerm] = useState(initialData?.term ?? "");
    const [assignedInstructors, setAssignedInstructors] = useState<string[]>(initialData?.assignedInstructors ?? []);
    const [eligibleGroups, setEligibleGroups] = useState<string[]>(initialData?.eligibleGroups ?? []);
    const [isPublished, setIsPublished] = useState(initialData?.isPublished ?? false);

    const [slots, setSlots] = useState<FormSlot[]>(
        initialData?.slots?.map((slot) => ({
            id: slot.id,
            type: slot.type,
            groupNumber: slot.groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            maxCapacity: slot.maxCapacity,
            assignedCount: slot.assignedCount,
        })) ?? [createSlot()],
    );

    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        const loadOptions = async () => {
            try {
                setLoadingOptions(true);
                setOptionsError(null);

                const [courseData, termData] = await Promise.all([
                    listCourses(),
                    listTerms(),
                ]);

                if (!active) return;

                setCourses(courseData);
                setTerms(termData);
            } catch (err: unknown) {
                if (!active) return;

                setOptionsError(
                    err instanceof Error
                        ? err.message
                        : "Failed to load courses and academic terms",
                );
            } finally {
                if (active) {
                    setLoadingOptions(false);
                }
            }
        };

        void loadOptions();

        return () => {
            active = false;
        };
    }, []);

    const updateSlot = (
        index: number,
        changes: Partial<FormSlot>,
    ) => {
        setSlots((current) =>
            current.map((slot, slotIndex) =>
                slotIndex === index
                    ? { ...slot, ...changes }
                    : slot,
            ),
        );
    };

    const addSlot = () => {
        setSlots((current) => [...current, createSlot()]);
    };

    const removeSlot = (index: number) => {
        if (slots.length === 1) return;

        setSlots((current) =>
            current.filter((_, slotIndex) => slotIndex !== index),
        );
    };

    const handleSubmit = async () => {
        setError(null);

        if (!course) {
            setError("Please select a course.");
            return;
        }

        if (!term) {
            setError("Please select an academic term.");
            return;
        }

        if (slots.length === 0) {
            setError("At least one slot is required.");
            return;
        }

        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];

            if (!slot.groupNumber.trim()) {
                setError(`Please enter a group number for Slot #${i + 1}.`);
                return;
            }

            if (!slot.room.trim()) {
                setError(`Please enter a room for Slot #${i + 1}.`);
                return;
            }

            if (!slot.startTime || !slot.endTime) {
                setError(
                    `Please enter both start and end times for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.startTime >= slot.endTime) {
                setError(
                    `End time must be after start time for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.maxCapacity < 0) {
                setError(
                    `Maximum capacity cannot be negative for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.assignedCount < 0) {
                setError(
                    `Assigned count cannot be negative for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.assignedCount > slot.maxCapacity) {
                setError(
                    `Assigned count cannot exceed maximum capacity for Slot #${i + 1}.`,
                );
                return;
            }
        }

        const data: OfferingFormData = {
            course,
            term,
            assignedInstructors,
            eligibleGroups,
            isPublished,
            slots: slots.map((slot) => ({
                ...slot,
            })),
        };

        await onSubmit(data);
    };

    const courseOptions = courses.map((item) => ({
        value: item._id,
        label: `${item.courseCode} — ${item.courseName}`,
    }));

    const termOptions = terms.map((item) => ({
        value: item._id,
        label: `${item.name} (${item.academicYear})`,
    }));

    if (loadingOptions) {
        return (
            <Stack align="center" py="xl">
                <Loader size="sm" />

                <Text size="sm" c="dimmed">
                    Loading courses and academic terms...
                </Text>
            </Stack>
        );
    }

    return (
        <Stack gap="lg">
            {optionsError && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Unable to load options"
                >
                    {optionsError}
                </Alert>
            )}

            {error && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Please check the form"
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            {/* GENERAL INFORMATION */}

            <Box>
                <Text fw={600} size="md">
                    General Information
                </Text>

                <Text size="sm" c="dimmed" mt={2}>
                    Select the catalogue course and academic term
                    for this offering.
                </Text>
            </Box>

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Select
                    label="Course"
                    placeholder="Select a course"
                    searchable
                    clearable
                    required
                    value={course}
                    onChange={(value) => setCourse(value ?? "")}
                    data={courseOptions}
                    disabled={isLoading}
                    nothingFoundMessage="No courses found"
                />

                <Select
                    label="Academic Term"
                    placeholder="Select an academic term"
                    searchable
                    clearable
                    required
                    value={term}
                    onChange={(value) => setTerm(value ?? "")}
                    data={termOptions}
                    disabled={isLoading}
                    nothingFoundMessage="No academic terms found"
                />
            </SimpleGrid>

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TagsInput
                    label="Assigned Instructors"
                    placeholder="Add instructor names"
                    value={assignedInstructors}
                    onChange={setAssignedInstructors}
                    clearable
                    disabled={isLoading}
                />

                <TagsInput
                    label="Eligible Groups"
                    placeholder="Add major / semester groups"
                    value={eligibleGroups}
                    onChange={setEligibleGroups}
                    clearable
                    disabled={isLoading}
                />
            </SimpleGrid>

            <Divider />

            {/* SLOTS */}

            <Box>
                <Group justify="space-between" mb="xs">
                    <Box>
                        <Text fw={600} size="md">
                            Slots
                        </Text>

                        <Text size="sm" c="dimmed" mt={2}>
                            Add the lecture, tutorial, and lab groups
                            for this offering.
                        </Text>
                    </Box>

                    <Button
                        variant="light"
                        leftSection={<IconPlus size={16} />}
                        onClick={addSlot}
                        disabled={isLoading}
                    >
                        Add Slot
                    </Button>
                </Group>
            </Box>

            <Stack gap="md">
                {slots.map((slot, index) => (
                    <Paper
                        key={slot.id ?? index}
                        withBorder
                        radius="md"
                        p="md"
                    >
                        <Stack gap="md">
                            <Group justify="space-between">
                                <Text fw={600}>
                                    Slot #{index + 1}
                                </Text>

                                <Button
                                    variant="subtle"
                                    color="red"
                                    size="xs"
                                    leftSection={
                                        <IconTrash size={15} />
                                    }
                                    onClick={() =>
                                        removeSlot(index)
                                    }
                                    disabled={
                                        slots.length === 1 ||
                                        isLoading
                                    }
                                >
                                    Remove
                                </Button>
                            </Group>

                            <SimpleGrid
                                cols={{ base: 1, sm: 3 }}
                            >
                                <Select
                                    label="Type"
                                    data={SLOT_TYPES}
                                    value={slot.type}
                                    onChange={(value) =>
                                        updateSlot(index, {
                                            type:
                                                (value as FormSlot["type"]) ??
                                                "Lecture",
                                        })
                                    }
                                    disabled={isLoading}
                                />

                                <TextInput
                                    label="Group"
                                    placeholder="e.g. 1"
                                    required
                                    value={slot.groupNumber}
                                    onChange={(event) =>
                                        updateSlot(index, {
                                            groupNumber:
                                                event.currentTarget.value,
                                        })
                                    }
                                    disabled={isLoading}
                                />

                                <Select
                                    label="Day"
                                    data={DAYS}
                                    value={slot.day}
                                    onChange={(value) =>
                                        updateSlot(index, {
                                            day:
                                                (value as FormSlot["day"]) ??
                                                "Saturday",
                                        })
                                    }
                                    disabled={isLoading}
                                />
                            </SimpleGrid>

                            <SimpleGrid
                                cols={{ base: 1, sm: 3 }}
                            >
                                <TextInput
                                    label="Room"
                                    placeholder="e.g. H3"
                                    required
                                    value={slot.room}
                                    onChange={(event) =>
                                        updateSlot(index, {
                                            room: event.currentTarget.value,
                                        })
                                    }
                                    disabled={isLoading}
                                />

                                <TextInput
                                    label="Start Time"
                                    type="time"
                                    required
                                    value={slot.startTime}
                                    onChange={(event) =>
                                        updateSlot(index, {
                                            startTime:
                                                event.currentTarget.value,
                                        })
                                    }
                                    disabled={isLoading}
                                />

                                <TextInput
                                    label="End Time"
                                    type="time"
                                    required
                                    value={slot.endTime}
                                    onChange={(event) =>
                                        updateSlot(index, {
                                            endTime:
                                                event.currentTarget.value,
                                        })
                                    }
                                    disabled={isLoading}
                                />
                            </SimpleGrid>

                            <SimpleGrid
                                cols={{ base: 1, sm: 2 }}
                            >
                                <NumberInput
                                    label="Maximum Capacity"
                                    required
                                    min={0}
                                    value={slot.maxCapacity}
                                    onChange={(value) =>
                                        updateSlot(index, {
                                            maxCapacity:
                                                typeof value ===
                                                "number"
                                                    ? value
                                                    : 0,
                                        })
                                    }
                                    disabled={isLoading}
                                />

                                <NumberInput
                                    label="Assigned Count"
                                    required
                                    min={0}
                                    value={slot.assignedCount}
                                    onChange={(value) =>
                                        updateSlot(index, {
                                            assignedCount:
                                                typeof value ===
                                                "number"
                                                    ? value
                                                    : 0,
                                        })
                                    }
                                    disabled={isLoading}
                                />
                            </SimpleGrid>
                        </Stack>
                    </Paper>
                ))}
            </Stack>

            {/* SUBMIT */}

            <Group justify="flex-end" mt="sm">
                <Button
                    onClick={handleSubmit}
                    loading={isLoading}
                    disabled={loadingOptions || !!optionsError}
                >
                    {initialData
                        ? "Save Changes"
                        : "Create Offering"}
                </Button>
            </Group>
        </Stack>
    );
}
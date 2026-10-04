import { useState, type FormEvent } from "react";
import {
    TextInput,
    Select,
    NumberInput,
    Button,
    Stack,
    Group,
    Text,
    Paper,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { CourseOffering, CourseOfferingSlot } from "../../api/offerings";

interface OfferingFormProps {
    initialData?: CourseOffering;
    onSubmit: (data: Omit<CourseOffering, "_id">) => Promise<void>;
    isLoading: boolean;
}

export default function OfferingForm({ initialData, onSubmit, isLoading }: OfferingFormProps) {
    const [slots, setSlots] = useState<CourseOfferingSlot[]>(
        initialData?.slots || [
            {
                id: "", // New slots have no ID
                type: "Lecture",
                groupNumber: "",
                day: "Monday",
                startTime: "08:00",
                endTime: "10:00",
                room: "",
                maxCapacity: 30,
                assignedCount: 0,
            }
        ]
    );

    const [formData, setFormData] = useState({
        course: initialData?.course || "",
        term: initialData?.term || "",
        assignedInstructors: initialData?.assignedInstructors || [],
        eligibleGroups: initialData?.eligibleGroups || [],
        isPublished: initialData?.isPublished ?? false,
    });

    const addSlot = () => {
        setSlots([...slots, {
            id: "",
            type: "Lecture",
            groupNumber: "",
            day: "Monday",
            startTime: "08:00",
            endTime: "10:00",
            room: "",
            maxCapacity: 30,
            assignedCount: 0,
        }]);
    };

    const removeSlot = (index: number) => {
        if (slots.length <= 1) return;
        setSlots(slots.filter((_, i) => i !== index));
    };

    const updateSlot = <K extends keyof CourseOfferingSlot>(
        index: number,
        field: K,
        value: CourseOfferingSlot[K],
    ) => {
        setSlots((currentSlots) =>
            currentSlots.map((slot, slotIndex) =>
                slotIndex === index ? { ...slot, [field]: value } : slot,
            ),
        );
    };

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        await onSubmit({
            ...formData,
            slots,
        });
    };

    return (
        <form onSubmit={handleSubmit}>
            <Stack gap="md">
                <Text fw={500}>General Information</Text>
                <Group grow>
                    <TextInput
                        label="Course ID"
                        placeholder="Enter Course MongoDB ID"
                        value={formData.course}
                        onChange={(e) => setFormData({ ...formData, course: e.target.value })}
                        required
                    />
                    <TextInput
                        label="Term ID"
                        placeholder="Enter Term MongoDB ID"
                        value={formData.term}
                        onChange={(e) => setFormData({ ...formData, term: e.target.value })}
                        required
                    />
                </Group>

                <Text fw={500} mt="md">Slots</Text>
                {slots.map((slot, index) => (
                    <Paper key={index} withBorder p="sm" radius="md" mb="sm">
                        <Group justify="space-between" mb="sm">
                            <Text fw={500}>Slot #{index + 1}</Text>
                            <Button
                                type="button"
                                variant="subtle"
                                color="red"
                                onClick={() => removeSlot(index)}
                                disabled={slots.length <= 1}
                            >
                                Remove
                            </Button>
                        </Group>
                        <Group grow>
                            <Select
                                label="Type"
                                data={["Lecture", "Tutorial", "Lab"]}
                                value={slot.type}
                                onChange={(val) => {
                                    if (val === "Lecture" || val === "Tutorial" || val === "Lab") {
                                        updateSlot(index, "type", val);
                                    }
                                }}
                            />
                            <TextInput
                                label="Group #"
                                value={slot.groupNumber}
                                onChange={(e) => updateSlot(index, "groupNumber", e.target.value)}
                                required
                            />
                            <Select
                                label="Day"
                                data={["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]}
                                value={slot.day}
                                onChange={(val) => {
                                    if (
                                        val === "Saturday" ||
                                        val === "Sunday" ||
                                        val === "Monday" ||
                                        val === "Tuesday" ||
                                        val === "Wednesday" ||
                                        val === "Thursday"
                                    ) {
                                        updateSlot(index, "day", val);
                                    }
                                }}
                            />
                        </Group>
                        <Group grow mt="sm">
                            <TextInput
                                label="Room"
                                value={slot.room}
                                onChange={(e) => updateSlot(index, "room", e.target.value)}
                                required
                            />
                            <TextInput
                                label="Start Time"
                                placeholder="HH:mm"
                                value={slot.startTime}
                                onChange={(e) => updateSlot(index, "startTime", e.target.value)}
                                required
                            />
                            <TextInput
                                label="End Time"
                                placeholder="HH:mm"
                                value={slot.endTime}
                                onChange={(e) => updateSlot(index, "endTime", e.target.value)}
                                required
                            />
                        </Group>
                        <Group grow mt="sm">
                            <NumberInput
                                label="Max Capacity"
                                value={slot.maxCapacity}
                                onChange={(val) => updateSlot(index, "maxCapacity", Number(val))}
                                required
                            />
                            <NumberInput
                                label="Assigned Count"
                                value={slot.assignedCount}
                                onChange={(val) => updateSlot(index, "assignedCount", Number(val))}
                                required
                            />
                        </Group>
                    </Paper>
                ))}
                <Button
                    type="button"
                    variant="outline"
                    onClick={addSlot}
                    leftSection={<IconPlus size={16} />}
                >
                    Add Slot
                </Button>

                <Button type="submit" loading={isLoading} mt="xl">
                    Save Course Offering
                </Button>
            </Stack>
        </form>
    );
}

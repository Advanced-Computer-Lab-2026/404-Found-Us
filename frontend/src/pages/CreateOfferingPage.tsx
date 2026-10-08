import { useState } from "react";
import { useNavigate } from "react-router";
import {
    Container,
    Stack,
    Group,
    Paper,
    TextInput,
    Select,
    NumberInput,
    Switch,
    Button,
    ActionIcon,
    Alert,
    Divider,
    Text,
    MultiSelect,
} from "@mantine/core";
import { IconTrash, IconPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader";
import { createOffering, type CourseOfferingSlot } from "../api/offerings";

export default function CreateOfferingPage() {
    const navigate = useNavigate();

    const initialSlot: CourseOfferingSlot = {
        id: "", // Will be ignored by backend on creation
        type: "Lecture",
        groupNumber: "1",
        day: "Monday",
        startTime: "08:00",
        endTime: "10:00",
        room: "",
        maxCapacity: 30,
        assignedCount: 0,
    };

    const [formData, setFormData] = useState({
        course: "",
        term: "",
        assignedInstructors: [] as string[],
        eligibleGroups: [] as string[],
        isPublished: false,
        slots: [initialSlot],
    });

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSlotChange = (index: number, field: keyof CourseOfferingSlot, value: any) => {
        const newSlots = [...formData.slots];
        newSlots[index] = { ...newSlots[index], [field]: value };
        setFormData({ ...formData, slots: newSlots });
    };

    const addSlot = () => {
        setFormData({
            ...formData,
            slots: [...formData.slots, { ...initialSlot, id: "" }],
        });
    };

    const removeSlot = (index: number) => {
        if (formData.slots.length === 1) return;
        const newSlots = formData.slots.filter((_, i) => i !== index);
        setFormData({ ...formData, slots: newSlots });
    };

    const validateForm = () => {
        if (!formData.course || !formData.term) {
            return "Course and Term are required.";
        }
        if (formData.slots.length === 0) {
            return "At least one slot is required.";
        }

        for (let i = 0; i < formData.slots.length; i++) {
            const slot = formData.slots[i];
            if (!slot.room || !slot.day) {
                return `Slot ${i + 1}: Room and Day are required.`;
            }
            if (slot.startTime >= slot.endTime) {
                return `Slot ${i + 1}: Start time must be before end time.`;
            }
            if (slot.maxCapacity < 0) {
                return `Slot ${i + 1}: Max capacity cannot be negative.`;
            }
            if (slot.assignedCount > slot.maxCapacity) {
                return `Slot ${i + 1}: Assigned count cannot exceed max capacity.`;
            }
        }
        return null;
    };

    const handleSubmit = async () => {
        const validationError = validateForm();
        if (validationError) {
            setError(validationError);
            return;
        }

        setLoading(true);
        setError(null);
        try {
            const newOffering = await createOffering(formData);
            navigate(`/course-offerings/${newOffering._id}`);
        } catch (err: any) {
            setError(err.response?.data?.details || err.response?.data?.error || err.message || "Failed to create offering");
        } finally {
            setLoading(false);
        }
    };

    return (
        <Container size="lg" py="xl">
            <Stack gap="xl">
                <Group justify="space-between" align="flex-end" wrap="nowrap">
                    <AppHeader
                        title="Create Course Offering"
                        subtitle="Define a new course offering and its scheduled slots"
                    />
                    <Button
                        variant="light"
                        onClick={() => navigate("/course-offerings")}
                        disabled={loading}
                        radius="md"
                    >
                        Cancel
                    </Button>
                </Group>

                {error && (
                    <Alert color="red" title="Error" onClose={() => setError(null)} withCloseButton>
                        {error}
                    </Alert>
                )}

                <Paper withBorder radius="lg" p="xl">
                    <Stack gap="lg">
                        <Text fw={600} size="lg">General Information</Text>
                        <Divider />

                        <Group grow>
                            <TextInput
                                label="Course Code"
                                placeholder="e.g. CS101"
                                value={formData.course}
                                onChange={(e) => setFormData({ ...formData, course: e.currentTarget.value })}
                                required
                            />
                            <TextInput
                                label="Academic Term"
                                placeholder="e.g. Fall 2026"
                                value={formData.term}
                                onChange={(e) => setFormData({ ...formData, term: e.currentTarget.value })}
                                required
                            />
                        </Group>

                        <Group grow>
                            <MultiSelect
                                label="Assigned Instructors"
                                placeholder="Add instructors"
                                data={[]}
                                value={formData.assignedInstructors}
                                onChange={(val) => setFormData({ ...formData, assignedInstructors: val })}
                                searchable
                            />
                            <MultiSelect
                                label="Eligible Groups"
                                placeholder="Add major/semester groups"
                                data={[]}
                                value={formData.eligibleGroups}
                                onChange={(val) => setFormData({ ...formData, eligibleGroups: val })}
                                searchable
                            />
                        </Group>

                        <Group justify="flex-end">
                            <Switch
                                label="Published"
                                checked={formData.isPublished}
                                onChange={(e) => setFormData({ ...formData, isPublished: e.currentTarget.checked })}
                            />
                        </Group>

                        <Text fw={600} size="lg" mt="xl">Scheduled Slots</Text>
                        <Divider />

                        <Stack gap="md">
                            {formData.slots.map((slot, index) => (
                                <Paper key={index} withBorder p="md" radius="md" bg="var(--mantine-color-gray-0)">
                                    <Group justify="space-between" mb="sm">
                                        <Text fw={500}>Slot #{index + 1}</Text>
                                        <ActionIcon
                                            color="red"
                                            variant="subtle"
                                            onClick={() => removeSlot(index)}
                                            disabled={formData.slots.length === 1}
                                        >
                                            <IconTrash size={18} />
                                        </ActionIcon>
                                    </Group>

                                    <Group grow>
                                        <Select
                                            label="Type"
                                            data={["Lecture", "Tutorial", "Lab"]}
                                            value={slot.type}
                                            onChange={(val) => handleSlotChange(index, "type", val)}
                                        />
                                        <TextInput
                                            label="Group Number"
                                            value={slot.groupNumber}
                                            onChange={(e) => handleSlotChange(index, "groupNumber", e.currentTarget.value)}
                                        />
                                        <Select
                                            label="Day"
                                            data={["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]}
                                            value={slot.day}
                                            onChange={(val) => handleSlotChange(index, "day", val)}
                                        />
                                    </Group>

                                    <Group grow mt="sm">
                                        <TextInput
                                            label="Start Time"
                                            placeholder="HH:mm"
                                            value={slot.startTime}
                                            onChange={(e) => handleSlotChange(index, "startTime", e.currentTarget.value)}
                                        />
                                        <TextInput
                                            label="End Time"
                                            placeholder="HH:mm"
                                            value={slot.endTime}
                                            onChange={(e) => handleSlotChange(index, "endTime", e.currentTarget.value)}
                                        />
                                        <TextInput
                                            label="Room"
                                            placeholder="e.g. Hall A"
                                            value={slot.room}
                                            onChange={(e) => handleSlotChange(index, "room", e.currentTarget.value)}
                                        />
                                    </Group>

                                    <Group grow mt="sm">
                                        <NumberInput
                                            label="Max Capacity"
                                            value={slot.maxCapacity}
                                            onChange={(val) => handleSlotChange(index, "maxCapacity", Number(val))}
                                        />
                                        <NumberInput
                                            label="Assigned Count"
                                            value={slot.assignedCount}
                                            onChange={(val) => handleSlotChange(index, "assignedCount", Number(val))}
                                        />
                                    </Group>
                                </Paper>
                            ))}

                            <Button
                                leftSection={<IconPlus size={18} />}
                                variant="outline"
                                onClick={addSlot}
                                radius="md"
                            >
                                Add Slot
                            </Button>
                        </Stack>

                        <Divider mt="xl" />

                        <Group justify="flex-end">
                            <Button
                                size="md"
                                onClick={handleSubmit}
                                loading={loading}
                                radius="md"
                            >
                                Create Offering
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            </Stack>
        </Container>
    );
}

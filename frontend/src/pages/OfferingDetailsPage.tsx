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
} from "@mantine/core";
import { IconTrash, IconEdit, IconX } from "@tabler/icons-react";
import { getOffering, updateOffering, deleteOffering, setPublishStatus, type CourseOffering } from "../api/offerings";
import OfferingForm from "../components/offerings/OfferingForm";

export default function OfferingDetailsPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [offering, setOffering] = useState<CourseOffering | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [saveLoading, setSaveLoading] = useState(false);
    const [publishLoading, setPublishLoading] = useState(false);

    const fetchOffering = useCallback(async () => {
        try {
            const data = await getOffering(id!);
            setOffering(data);
            setError(null);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to load offering details");
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        let isCurrent = true;
        getOffering(id!)
            .then((data) => {
                if (isCurrent) {
                    setOffering(data);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (isCurrent) {
                    setError(err instanceof Error ? err.message : "Failed to load offering details");
                }
            })
            .finally(() => {
                if (isCurrent) {
                    setLoading(false);
                }
            });

        return () => {
            isCurrent = false;
        };
    }, [id]);

    const handleSave = async (data: Omit<CourseOffering, "_id">) => {
        setSaveLoading(true);
        setError(null);
        try {
            await updateOffering(id!, data);
            await fetchOffering();
            setIsEditing(false);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to update offering");
        } finally {
            setSaveLoading(false);
        }
    };

    const handlePublishToggle = async (value: boolean) => {
        setPublishLoading(true);
        setError(null);
        try {
            await setPublishStatus(id!, value);
            await fetchOffering();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to update publish status");
        } finally {
            setPublishLoading(false);
        }
    };

    const handleDelete = async () => {
        try {
            await deleteOffering(id!);
            navigate("/course-offerings");
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to delete offering");
        }
    };

    if (loading) {
        return (
            <Box style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
                <Loader size="xl" />
            </Box>
        );
    }

    if (error && !offering) {
        return (
            <Box style={{ padding: '2rem' }}>
                <Alert color="red" title="Error">{error}</Alert>
                <Button mt="md" onClick={fetchOffering}>Retry</Button>
            </Box>
        );
    }

    if (!offering) return <Text>Offering not found.</Text>;

    return (
        <Stack gap="lg">
            <Group justify="space-between">
                <Box>
                    <Title order={2}>{offering.course}</Title>
                    <Text color="dimmed">Offering ID: {offering._id}</Text>
                </Box>
                <Group>
                    <Button
                        variant="light"
                        color="red"
                        leftSection={<IconTrash size={16} />}
                        onClick={() => {
                            if (confirm("Are you sure you want to delete this offering?")) {
                                handleDelete();
                            }
                        }}
                    >
                        Delete
                    </Button>
                    <Button
                        leftSection={isEditing ? <IconX size={16} /> : <IconEdit size={16} />}
                        onClick={() => setIsEditing(!isEditing)}
                    >
                        {isEditing ? "Cancel" : "Edit Offering"}
                    </Button>
                </Group>
            </Group>

            {error && (
                <Alert color="red">
                    <Group justify="space-between" gap="sm">
                        <Text>{error}</Text>
                        <ActionIcon
                            aria-label="Dismiss error"
                            variant="subtle"
                            color="red"
                            onClick={() => setError(null)}
                        >
                            <IconX size={16} />
                        </ActionIcon>
                    </Group>
                </Alert>
            )}

            <Paper withBorder p="md" radius="md">
                <Group justify="space-between" mb="md">
                    <Text fw={500} size="lg">General Details</Text>
                    <Group>
                        <Text size="sm">Published</Text>
                        <Switch
                            checked={offering.isPublished}
                            onChange={(e) => handlePublishToggle(e.currentTarget.checked)}
                            disabled={publishLoading}
                        />
                    </Group>
                </Group>

                <Divider mb="md" />

                <Group grow mb="md">
                    <Box>
                        <Text color="dimmed" size="xs">Course</Text>
                        <Text fw={500}>{offering.course}</Text>
                    </Box>
                    <Box>
                        <Text color="dimmed" size="xs">Term</Text>
                        <Text fw={500}>{offering.term}</Text>
                    </Box>
                </Group>

                <Text fw={500} mt="md" mb="sm">Slots</Text>
                <Table verticalSpacing="sm" highlightOnHover>
                    <thead>
                        <tr>
                            <th>Type</th>
                            <th>Group</th>
                            <th>Day</th>
                            <th>Time</th>
                            <th>Room</th>
                            <th>Capacity</th>
                            <th>Assigned</th>
                            <th>Remaining</th>
                        </tr>
                    </thead>
                    <tbody>
                        {offering.slots.map((slot) => (
                            <tr key={slot.id}>
                                <td><Badge variant="light">{slot.type}</Badge></td>
                                <td>{slot.groupNumber}</td>
                                <td>{slot.day}</td>
                                <td>{slot.startTime} - {slot.endTime}</td>
                                <td>{slot.room}</td>
                                <td>{slot.maxCapacity}</td>
                                <td>{slot.assignedCount}</td>
                                <td><Text fw={700}>{slot.remainingCapacity}</Text></td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
            </Paper>

            {isEditing && (
                <Paper withBorder p="md" radius="md" bg="var(--mantine-color-gray-0)">
                    <OfferingForm
                        initialData={offering}
                        onSubmit={handleSave}
                        isLoading={saveLoading}
                    />
                </Paper>
            )}
        </Stack>
    );
}

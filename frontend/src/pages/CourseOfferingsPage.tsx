import { useEffect, useState } from "react";
import {
    Paper,
    Text,
    Group,
    Button,
    Table,
    Badge,
    Checkbox,
    Loader,
    Alert,
    Stack,
    Box
} from "@mantine/core";
import { IconPlus, IconEye } from "@tabler/icons-react";
import { getOfferings, type CourseOffering } from "../api/offerings";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader";

export default function CourseOfferingsPage() {
    const navigate = useNavigate();
    const [offerings, setOfferings] = useState<CourseOffering[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isPublishedOnly, setIsPublishedOnly] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        const loadOfferings = async () => {
            try {
                const data = await getOfferings({ isPublished: isPublishedOnly });
                if (isCurrent) {
                    setOfferings(data);
                    setError(null);
                }
            } catch (err: unknown) {
                if (isCurrent) {
                    setError(err instanceof Error ? err.message : "Failed to load course offerings");
                }
            } finally {
                if (isCurrent) {
                    setLoading(false);
                }
            }
        };

        void loadOfferings();
        return () => {
            isCurrent = false;
        };
    }, [isPublishedOnly, refreshKey]);

    const retryLoading = () => {
        setLoading(true);
        setRefreshKey((key) => key + 1);
    };

    if (loading) {
        return (
            <Box style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
                <Loader size="xl" />
            </Box>
        );
    }

    if (error) {
        return (
            <Box style={{ padding: '2rem' }}>
                <Alert color="red" title="Error">{error}</Alert>
                <Button mt="md" onClick={retryLoading}>Retry</Button>
            </Box>
        );
    }

    return (
        <Stack gap="lg">
            <Group justify="space-between">
                <AppHeader
                    title="Course Offerings"
                    subtitle="Manage all course offerings for the current term"
                />
                <Group>
                    <Checkbox
                        label="Published Only"
                        checked={isPublishedOnly}
                        onChange={(event) => {
                            setLoading(true);
                            setIsPublishedOnly(event.currentTarget.checked);
                        }}
                    />
                    <Button
                        leftSection={<IconPlus size={16} />}
                        onClick={() => navigate("/course-offerings/new")}
                    >
                        Create Offering
                    </Button>
                </Group>
            </Group>

            <Paper withBorder p="md" radius="md">
                {offerings.length === 0 ? (
                    <Box style={{ textAlign: 'center', padding: '3rem' }}>
                        <Text color="dimmed">No course offerings found.</Text>
                    </Box>
                ) : (
                    <Table verticalSpacing="sm" highlightOnHover>
                        <thead>
                            <tr>
                                <th>Course ID</th>
                                <th>Published</th>
                                <th>Slots</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {offerings.map((offering) => (
                                <tr key={offering._id}>
                                    <td>{offering.course}</td>
                                    <td>
                                        <Badge color={offering.isPublished ? "green" : "gray"}>
                                            {offering.isPublished ? "Published" : "Draft"}
                                        </Badge>
                                    </td>
                                    <td>{offering.slots.length}</td>
                                    <td>
                                        <Button
                                            variant="light"
                                            leftSection={<IconEye size={16} />}
                                            onClick={() => navigate(`/course-offerings/${offering._id}`)}
                                        >
                                            View Details
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                )}
            </Paper>
        </Stack>
    );
}

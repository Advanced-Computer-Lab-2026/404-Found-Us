import { useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Box,
    Button,
    Divider,
    Group,
    Paper,
    Stack,
    Switch,
    TagsInput,
    Text,
    ThemeIcon,
    Title,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconArrowLeft,
    IconBook,
    IconCheck,
    IconUsers,
    IconUser,
} from "@tabler/icons-react";

import {
    createOffering,
    type CourseOffering,
} from "../api/offerings";
import OfferingForm from "../components/offerings/OfferingForm";

type OfferingFormData = Omit<CourseOffering, "_id">;

export default function CreateOfferingPage() {
    const navigate = useNavigate();

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleCreate = async (data: OfferingFormData) => {
        setLoading(true);
        setError(null);

        try {
            const offering = await createOffering(data);

            navigate(`/course-offerings/${offering._id}`);
        } catch (err: unknown) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to create course offering",
            );
        } finally {
            setLoading(false);
        }
    };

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
                        onClick={() => navigate("/course-offerings")}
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
                                Create Course Offering
                            </Title>

                            <Text size="sm" c="dimmed">
                                Create an offering and define its scheduled
                                lecture, tutorial, and lab groups
                            </Text>
                        </Box>
                    </Group>
                </Stack>

                <Button
                    variant="light"
                    onClick={() => navigate("/course-offerings")}
                    disabled={loading}
                >
                    Cancel
                </Button>
            </Group>

            {/* ================= ERROR ================= */}

            {error && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Unable to create course offering"
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            {/* ================= COURSE + TERM + SLOTS ================= */}

            <Paper
                withBorder
                radius="lg"
                p="xl"
            >
                <OfferingForm
                    onSubmit={handleCreate}
                    isLoading={loading}
                />
            </Paper>

        </Stack>
    );
}
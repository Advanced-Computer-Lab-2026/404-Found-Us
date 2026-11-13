import { useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Paper,
    Stack,
    Loader,
    Center,
} from "@mantine/core";
import {
    Box,
    Button,
    Group,
    Paper,
    Stack,
    Text,
    ThemeIcon,
    Title,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconArrowLeft,
    IconBook,
} from "@tabler/icons-react";
import { BackNavigation } from "../components/BackNavigation.tsx";
import { createOffering, type CourseOffering } from "../api/offerings";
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
            setError(err instanceof Error ? err.message : "Failed to create course offering");
        } finally {
            setLoading(false);
        }
    };

    return (
        <Stack gap="lg">
            <BackNavigation label="Course Offerings" to="/course-offerings" />

            {/* ================= ERROR ================= */}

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

            {loading && (
                <Center py={50}>
                    <Loader color="brand" />
                </Center>
            )}

            {/* ================= COURSE + TERM + SLOTS ================= */}

            <Paper withBorder radius="lg" p="xl">
                <OfferingForm onSubmit={handleCreate} isLoading={loading} />
            </Paper>
        </Stack>
    );
}

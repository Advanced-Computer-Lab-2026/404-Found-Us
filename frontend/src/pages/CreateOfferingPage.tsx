import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    Alert,
    Paper,
    Stack,
    Loader,
    Center,
    Button,
} from "@mantine/core";

import { IconAlertCircle, IconArrowLeft } from "@tabler/icons-react";
import {
    createOffering,
    getOffering,
    updateOffering,
    type CourseOffering,
} from "../api/offerings";
import { getCourse } from "../api/courses";
    IconAlertCircle,
} from "@tabler/icons-react";
import { BackNavigation } from "../components/BackNavigation.tsx";
import { createOffering, type CourseOffering } from "../api/offerings";
import OfferingForm from "../components/offerings/OfferingForm";

type OfferingFormData = Omit<CourseOffering, "_id">;

export default function CreateOfferingPage() {
    const navigate = useNavigate();
    const { id } = useParams();
    const isEditing = Boolean(id);

    const [loading, setLoading] = useState(false);
    const [initialLoading, setInitialLoading] = useState(isEditing);
    const [initialData, setInitialData] = useState<CourseOffering | null>(null);
    const [lockedCourseLabel, setLockedCourseLabel] = useState<string | undefined>();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!id) return;

        let isCurrent = true;

        getOffering(id)
            .then(async (offering) => {
                if (!isCurrent) return;

                setInitialData(offering);

                try {
                    const course = await getCourse(offering.course);
                    if (isCurrent) {
                        setLockedCourseLabel(`${course.courseCode} — ${course.courseName}`);
                    }
                } catch {
                    // OfferingForm also resolves the label from the loaded course catalogue.
                    if (isCurrent) setLockedCourseLabel(undefined);
                }
            })
            .catch((err: unknown) => {
                if (isCurrent) {
                    setError(err instanceof Error ? err.message : "Failed to load course offering");
                }
            })
            .finally(() => {
                if (isCurrent) setInitialLoading(false);
            });

        return () => {
            isCurrent = false;
        };
    }, [id]);

    const handleSubmit = async (data: OfferingFormData) => {
        setLoading(true);
        setError(null);

        try {
            const offering = id
                ? await updateOffering(id, data)
                : await createOffering(data);

            navigate(`/course-offerings/${offering._id}`);
        } catch (err: unknown) {
            setError(
                err instanceof Error
                    ? err.message
                    : `Failed to ${isEditing ? "update" : "create"} course offering`,
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <Stack gap="lg">
            <Button
                variant="subtle"
                size="sm"
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate(isEditing ? `/course-offerings/${id}` : "/course-offerings")}
                w="fit-content"
            >
                Back to Course Offerings
            </Button>

            {/* ================= ERROR ================= */}

            {error && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title={`Unable to ${isEditing ? "edit" : "create"} course offering`}
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            {initialLoading && (
                <Center py={50}>
                    <Loader color="brand" />
                </Center>
            )}

            {/* ================= COURSE + TERM + SLOTS ================= */}

            {!initialLoading && (!isEditing || initialData) && (
                <Paper withBorder radius="lg" p="xl">
                    <OfferingForm
                        initialData={initialData ?? undefined}
                        lockedCourseLabel={lockedCourseLabel}
                        onSubmit={handleSubmit}
                        isLoading={loading}
                    />
                </Paper>
            )}
        </Stack>
    );
}

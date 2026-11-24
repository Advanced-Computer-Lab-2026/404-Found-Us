import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router";
import { Alert, Paper, Stack } from "@mantine/core";

import { IconAlertCircle } from "@tabler/icons-react";
import {
    createOffering,
    getOffering,
    updateOffering,
    type CourseOffering,
} from "../api/offerings";
import { getCourse } from "../api/courses";
import OfferingForm from "../components/offerings/OfferingForm";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { finishForm } from "../utils/pageHistory.ts";

type OfferingFormData = Omit<CourseOffering, "_id">;

export default function CreateOfferingPage() {
    const navigate = useNavigate();
    const location = useLocation();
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

            showSuccess(id ? "Offering updated" : "Offering created");
            finishForm(location.pathname);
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
                <LoadingState />
            )}

            {/* ================= COURSE + TERM + SLOTS ================= */}

            {!initialLoading && (!isEditing || initialData) && (
                <Paper withBorder p="xl">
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

import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { createOffering, getOffering, updateOffering, type CourseOffering } from "../api/offerings";
import { getCourse } from "../api/courses";
import OfferingForm from "../components/offerings/OfferingForm";
import { ErrorState, LoadingState, PageBack, PageStack } from "../components/ui/index.tsx";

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
            const offering = id ? await updateOffering(id, data) : await createOffering(data);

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
        <PageStack>
            <PageBack
                to={isEditing ? `/course-offerings/${id}` : "/course-offerings"}
                label="Back"
            />

            {error && <ErrorState message={error} />}

            {initialLoading && <LoadingState />}

            {/* COURSE + TERM + SLOTS */}
            {!initialLoading && (!isEditing || initialData) && (
                <OfferingForm
                    initialData={initialData ?? undefined}
                    lockedCourseLabel={lockedCourseLabel}
                    onSubmit={handleSubmit}
                    isLoading={loading}
                />
            )}
        </PageStack>
    );
}

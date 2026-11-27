import { useCallback, useEffect, useMemo, useState } from "react";
import { Paper, Stack } from "@mantine/core";
import { useLocation, useNavigate } from "react-router";
import type { CourseOfferingWithCourse } from "../api/offerings.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { getScheduleTemplates, type ScheduleTemplate } from "../api/scheduleTemplates.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { loadTemplateOfferings } from "../components/scheduleTemplates/loadTemplateOfferings.ts";
import { TemplateEditor } from "../components/scheduleTemplates/TemplateEditor.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { errorMessage } from "../utils/errors.ts";
import { finishForm, previousPage } from "../utils/pageHistory.ts";

interface FormData {
    terms: Term[];
    offerings: CourseOfferingWithCourse[];
    /** The templates there are, so the form can tell a repeat before saving. */
    templates: ScheduleTemplate[];
}

/** Req 28: creating a standard schedule template. */
export function CreateScheduleTemplatePage() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const [data, setData] = useState<FormData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(
        () =>
            Promise.all([listTerms(), loadTemplateOfferings(), getScheduleTemplates()])
                .then(([terms, offerings, templates]) => {
                    setData({ terms, offerings, templates });
                    setError(null);
                })
                .catch((err: unknown) => setError(errorMessage(err, "Something went wrong"))),
        [],
    );

    useEffect(() => {
        void load();
    }, [load]);

    const offeringById = useMemo(
        () => new Map((data?.offerings ?? []).map((offering) => [offering._id, offering])),
        [data],
    );

    /** Back to where the user came from, so the filters of the list are kept. */
    function cancel() {
        const previous = previousPage(pathname + search);
        if (previous) void navigate(-previous.steps);
        else void navigate("/schedule-templates", { replace: true });
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Add template" />
            {error && <ErrorState message={error} onRetry={() => void load()} />}
            {!data && !error && <LoadingState />}
            {data && (
                <Paper withBorder radius="lg" p={20} className="template-editor-card">
                    <TemplateEditor
                        template={null}
                        existing={data.templates}
                        terms={data.terms}
                        offerings={data.offerings}
                        offeringById={offeringById}
                        saving={saving}
                        setSaving={setSaving}
                        onCancel={cancel}
                        onSaved={() => {
                            finishForm(pathname);
                            void navigate("/schedule-templates");
                        }}
                    />
                </Paper>
            )}
        </Stack>
    );
}

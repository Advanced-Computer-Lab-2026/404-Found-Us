import { useCallback, useEffect, useMemo, useState } from "react";
import { Paper, Stack } from "@mantine/core";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import type { CourseOfferingWithCourse } from "../api/offerings.ts";
import { getScheduleTemplates, type ScheduleTemplate } from "../api/scheduleTemplates.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { loadTemplateOfferings } from "../components/scheduleTemplates/loadTemplateOfferings.ts";
import { describeTemplate, templateName } from "../components/scheduleTemplates/templateDetails.ts";
import { TemplateEditor } from "../components/scheduleTemplates/TemplateEditor.tsx";
import { TemplateStudentsModal } from "../components/scheduleTemplates/TemplateStudentsModal.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { errorMessage } from "../utils/errors.ts";
import { finishForm, previousPage } from "../utils/pageHistory.ts";

interface TemplateData {
    template: ScheduleTemplate | null;
    templates: ScheduleTemplate[];
    terms: Term[];
    offerings: CourseOfferingWithCourse[];
}

/** The template of the URL with what its pages need: terms, offerings and seats. */
function useTemplateData() {
    const { id } = useParams<{ id: string }>();
    const [data, setData] = useState<TemplateData | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Seats live on the offerings, so they are read together with the templates.
    const load = useCallback(
        () =>
            Promise.all([getScheduleTemplates(), listTerms(), loadTemplateOfferings()])
                .then(([templates, terms, offerings]) => {
                    setData({
                        template: templates.find((item) => item._id === id) ?? null,
                        templates,
                        terms,
                        offerings,
                    });
                    setError(null);
                })
                .catch((err: unknown) => setError(errorMessage(err, "Something went wrong"))),
        [id],
    );

    useEffect(() => {
        void load();
    }, [load]);

    const offeringById = useMemo(
        () => new Map((data?.offerings ?? []).map((offering) => [offering._id, offering])),
        [data],
    );
    return { data, error, load, offeringById };
}

/** Back to the templates list, as the user left it (its filters are in its URL). */
function useBackToList() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    return useCallback(() => {
        const previous = previousPage(pathname + search);
        if (previous) void navigate(-previous.steps);
        else void navigate("/schedule-templates", { replace: true });
    }, [navigate, pathname, search]);
}

/** Req 29: editing a standard schedule template, on its own page like adding one. */
export function EditScheduleTemplatePage() {
    const { pathname } = useLocation();
    const { data, error, load, offeringById } = useTemplateData();
    const back = useBackToList();
    const [saving, setSaving] = useState(false);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title={data?.template ? `Edit ${templateName(data.template)}` : "Edit template"}
            />
            {error && <ErrorState message={error} onRetry={() => void load()} />}
            {!data && !error && <LoadingState />}
            {data && !data.template && <ErrorState message="This template no longer exists." />}
            {data?.template && (
                <Paper withBorder radius="lg" p={20} className="template-editor-card">
                    <TemplateEditor
                        key={data.template._id}
                        template={data.template}
                        terms={data.terms}
                        offerings={data.offerings}
                        offeringById={offeringById}
                        saving={saving}
                        setSaving={setSaving}
                        onCancel={back}
                        onSaved={() => {
                            finishForm(pathname);
                            back();
                        }}
                    />
                </Paper>
            )}
        </Stack>
    );
}

/** Req 30: a template's students, and assigning or reassigning more, on its own page. */
export function ScheduleTemplateStudentsPage() {
    const navigate = useNavigate();
    const { data, error, load, offeringById } = useTemplateData();
    // ?from=<template>: that template's students arrive ticked, to move them here.
    const [params] = useSearchParams();
    const back = useBackToList();
    const template = data?.template ?? null;
    const seatsLeft = template
        ? describeTemplate(template.allocatedSlots, template, offeringById).seatsLeft
        : null;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title={template ? `Students · ${templateName(template)}` : "Template students"}
            />
            {error && <ErrorState message={error} onRetry={() => void load()} />}
            {!data && !error && <LoadingState />}
            {data && !template && <ErrorState message="This template no longer exists." />}
            {template && (
                <TemplateStudentsModal
                    key={template._id}
                    inline
                    template={template}
                    moveFrom={params.get("from")}
                    // Back to the list, where the old group's template can now be unpublished
                    onMoved={() =>
                        navigate(`/schedule-templates?unpublish=${params.get("from")}`, {
                            replace: true,
                        })
                    }
                    seatsLeft={seatsLeft}
                    onClose={back}
                    onChanged={load}
                />
            )}
        </Stack>
    );
}

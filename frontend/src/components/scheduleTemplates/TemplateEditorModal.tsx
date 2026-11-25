import { useState, type ComponentProps } from "react";
import { Modal } from "@mantine/core";
import type { ScheduleTemplate } from "../../api/scheduleTemplates.ts";
import { TemplateEditor } from "./TemplateEditor.tsx";
import { templateName } from "./templateDetails.ts";

type EditorProps = ComponentProps<typeof TemplateEditor>;

/** Req 29: changing the courses of a template, over the list. */
export function TemplateEditorModal({
    template,
    onClose,
    onSaved,
    ...data
}: Pick<EditorProps, "terms" | "offerings" | "offeringById"> & {
    template: ScheduleTemplate;
    onClose: () => void;
    onSaved: () => Promise<void>;
}) {
    const [saving, setSaving] = useState(false);

    return (
        <Modal
            opened
            onClose={saving ? () => undefined : onClose}
            closeOnClickOutside={false}
            // Escape closes the timetable preview, which is open over this one.
            closeOnEscape={false}
            size="min(900px, 97vw)"
            yOffset={24}
            title={`Edit ${templateName(template)}`}
        >
            <TemplateEditor
                template={template}
                {...data}
                saving={saving}
                setSaving={setSaving}
                onCancel={onClose}
                onSaved={async () => {
                    await onSaved();
                    onClose();
                }}
            />
        </Modal>
    );
}

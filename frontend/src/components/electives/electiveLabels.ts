/** Words for the elective attributes stored in the database (Req 132-134). */
const STYLE_LABELS: Record<string, string> = {
    "project-based": "Project-based",
    "lab-based": "Lab-based",
    "theory-based": "Theory-based",
    "research-based": "Research-based",
    exams: "Exams",
    projects: "Projects",
    assignments: "Assignments",
    mixed: "Mixed assessment",
    light: "Light workload",
    medium: "Medium workload",
    heavy: "Heavy workload",
};

export function attributeLabel(value: string): string {
    return STYLE_LABELS[value] ?? value;
}

export const TEACHING_OPTIONS = [
    "project-based",
    "lab-based",
    "theory-based",
    "research-based",
].map((value) => ({ value, label: attributeLabel(value) }));
export const ASSESSMENT_OPTIONS = ["exams", "projects", "assignments", "mixed"].map((value) => ({
    value,
    label: attributeLabel(value),
}));
export const WORKLOAD_OPTIONS = ["light", "medium", "heavy"].map((value) => ({
    value,
    label: attributeLabel(value).replace(" workload", ""),
}));

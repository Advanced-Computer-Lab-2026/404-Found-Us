import data from "../assets/motivation-messages.json";

type Message = {
    id: string;
    title: string;
    text: string;
    tone: "celebrate" | "encourage" | "support" | "focus" | "tip";
    types?: string[];
    gpaBands?: string[];
    stages?: string[];
};
type Input = {
    userId: string;
    firstName?: string;
    studentType?: string;
    gpa?: number;
    completedHours?: number;
    semester?: number;
};
const source = data as {
    config: {
        gpaScale: { direction: string; bands: { id: string; max: number }[]; noGpaBand: string };
        semesterStages: { id: string; semesters: number[] }[];
    };
    messages: Message[];
};

export function getGpaBand(gpa?: number, completedHours?: number) {
    if (gpa == null || !Number.isFinite(gpa) || (completedHours === 0 && gpa === 0))
        return source.config.gpaScale.noGpaBand;
    const bands = source.config.gpaScale.bands;
    if (source.config.gpaScale.direction === "lower_is_better")
        return bands.find((band) => gpa <= band.max)?.id ?? bands.at(-1)?.id;
    return [...bands].reverse().find((band) => gpa >= band.max)?.id ?? bands[0]?.id;
}
export function getSemesterStage(semester?: number) {
    return (
        source.config.semesterStages.find(
            (stage) => semester != null && stage.semesters.includes(semester),
        )?.id ?? "any"
    );
}
function hash(value: string) {
    return (
        [...value].reduce(
            (result, char) => ((result << 5) - result + char.charCodeAt(0)) | 0,
            0,
        ) >>> 0
    );
}
function matches(message: Message, type: string, band: string | undefined, stage: string) {
    return (
        (!message.types || message.types.includes(type)) &&
        (!message.gpaBands || (band != null && message.gpaBands.includes(band))) &&
        (!message.stages || message.stages.includes(stage))
    );
}
function score(message: Message) {
    return (message.types ? 2 : 0) + (message.gpaBands ? 2 : 0) + (message.stages ? 1 : 0);
}
export function formatMotivation(message: Message, input: Input) {
    if (message.text.includes("{gpa}") && input.gpa == null) return null;
    let text = message.text.replace(
        /,?\s*\{firstName\}/g,
        input.firstName ? `, ${input.firstName}` : "",
    );
    text = text
        .replace("{semester}", input.semester?.toString() ?? "")
        .replace("{gpa}", input.gpa?.toFixed(2) ?? "");
    return { ...message, text: text.replace(/\s+/g, " ").trim() };
}
export function getMotivationPool(input: Input) {
    const type =
        input.studentType === "Advising" || input.studentType === "Advising Student"
            ? "advising"
            : "normal";
    const band = getGpaBand(input.gpa, input.completedHours);
    const stage = getSemesterStage(input.semester);
    const valid = source.messages.filter((message) => formatMotivation(message, input));
    const matchesFound = valid.filter((message) => matches(message, type, band, stage));
    const levels = [...new Set(matchesFound.map(score))].sort((a, b) => b - a);
    const chosen = matchesFound.filter(
        (message) =>
            score(message) === levels[0] ||
            (matchesFound.filter((item) => score(item) === levels[0]).length < 3 &&
                score(message) === levels[1]),
    );
    return chosen.length
        ? chosen
        : valid.filter((message) => !message.types && !message.gpaBands && !message.stages);
}
export function getMotivationMessage(input: Input) {
    const pool = getMotivationPool(input);
    if (!pool.length) return null;
    const date = new Date().toLocaleDateString("en-CA");
    return formatMotivation(pool[hash(`${input.userId}${date}`) % pool.length], input);
}

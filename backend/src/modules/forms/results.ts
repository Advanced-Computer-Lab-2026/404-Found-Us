import type mongoose from "mongoose";
import type { AnswerValue } from "@404-found-us/shared";
import { toQuestion, type IForm } from "./Form.js";
import { FormResponse } from "./FormResponse.js";
import { TeamMembership } from "./TeamMembership.js";
import { audienceUsers } from "./audience.js";
import { toCsv } from "./csv.js";
import { findFiles } from "./files.js";

type FormDoc = IForm & { _id: mongoose.Types.ObjectId };

/** Everything a creator sees about the answers to one form. */
export async function formResults(form: FormDoc) {
    const responses = await FormResponse.find({ formId: form._id }).sort({ createdAt: 1 });
    const teams = await TeamMembership.find({ formId: form._id });
    const files = await findFiles({ "metadata.formId": form._id });

    // Someone has answered if they submitted, or accepted a place in a team that did.
    const answered = new Set([
        ...responses.map((response) => String(response.userId)),
        ...teams.filter((row) => row.status === "Accepted").map((row) => String(row.userId)),
    ]);
    const audience = await audienceUsers(form);
    const waiting = audience
        .filter((user) => !answered.has(String(user._id)))
        .map((user) => ({
            id: String(user._id),
            fullName: user.fullName,
            email: user.email,
            studentId: user.student?.studentId,
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));

    return {
        form: {
            title: form.title,
            publicId: form.publicId,
            status: form.status,
            questions: form.questions.map(toQuestion),
        },
        audienceCount: audience.length,
        responses: responses.map((response) => {
            const { fullName, email, role, studentId, major, semester } = response.respondent;
            return {
                id: String(response._id),
                respondent: { fullName, email, role, studentId, major, semester },
                answers: response.answers as Record<string, AnswerValue>,
                submittedAt: response.createdAt.toISOString(),
                updatedAt: response.updatedAt.toISOString(),
                team: teams
                    .filter(
                        (row) =>
                            row.responseId.equals(response._id) && !row.userId.equals(row.leaderId),
                    )
                    .map(({ studentId, fullName, status }) => ({ studentId, fullName, status })),
            };
        }),
        files: Object.fromEntries(files.map((file) => [String(file._id), file.filename])),
        waiting,
    };
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Cairo" });

export async function resultsCsv(form: FormDoc): Promise<string> {
    const { responses, files } = await formResults(form);
    const header = [
        "Submitted",
        "Last edited",
        "Name",
        "Email",
        "Role",
        "Student ID",
        "Major",
        "Semester",
        ...form.questions.map((question) => question.label),
    ];
    const rows = responses.map((response) => {
        const { respondent } = response;
        return [
            when(response.submittedAt),
            when(response.updatedAt),
            respondent.fullName,
            respondent.email,
            respondent.role,
            respondent.studentId,
            respondent.major,
            respondent.semester,
            ...form.questions.map((question) => {
                if (question.type === "team") {
                    return response.team
                        .map((m) => `${m.fullName} (${m.studentId}) ${m.status}`)
                        .join("; ");
                }
                const value = response.answers[question.id];
                if (Array.isArray(value)) return value.join("; ");
                if (question.type === "file" && value) return files[String(value)];
                return value;
            }),
        ];
    });
    return toCsv([header, ...rows]);
}

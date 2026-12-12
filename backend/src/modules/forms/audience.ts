import { audienceKindsFor, audienceSchema, type FormAudience } from "@404-found-us/shared";
import { STUDENT_ROLES, User, type UserDocument } from "../users/User.js";
import type { IForm } from "./Form.js";
import { filterCondition } from "./studentFilters.js";

/** The users an audience reaches. Instructors cannot sign in, so they are never included. */
async function audienceFilter(audience: FormAudience, owner: UserDocument) {
    const conditions: Record<string, unknown>[] = [{ isActive: true, role: { $ne: "Instructor" } }];
    switch (audience.kind) {
        case "everyone":
            break;
        case "roles":
            conditions.push({ role: { $in: audience.roles } });
            break;
        case "students":
            conditions.push({ role: { $in: STUDENT_ROLES } });
            for (const filter of audience.filters) {
                conditions.push(await filterCondition(filter, owner._id));
            }
            break;
        case "ids":
            conditions.push({ "student.studentId": { $in: audience.studentIds } });
            break;
    }
    return { $and: conditions };
}

type AudienceForm = Pick<IForm, "ownerId" | "audience">;

/** The owner and audience, when the owner is still allowed to use that kind of audience. */
async function resolve(form: AudienceForm) {
    const owner = await User.findById(form.ownerId);
    // Parsed again, so an audience saved in an older shape counts as not chosen.
    const audience = audienceSchema.safeParse(form.audience).data;
    if (!owner || !audience || !audienceKindsFor(owner.role).includes(audience.kind)) return null;
    return { owner, audience };
}

export async function isInAudience(form: AudienceForm, user: UserDocument): Promise<boolean> {
    const target = await resolve(form);
    if (!target) return false;
    const filter = await audienceFilter(target.audience, target.owner);
    return Boolean(await User.exists({ $and: [{ _id: user._id }, filter] }));
}

export async function summarizeAudience(
    form: AudienceForm,
): Promise<{ count: number; problem: string | null }> {
    const target = await resolve(form);
    if (!target) {
        return {
            count: 0,
            problem: form.audience
                ? "The form's owner cannot send to this audience"
                : "Choose who the form is for",
        };
    }
    const { audience, owner } = target;
    const filter = await audienceFilter(audience, owner);
    const count = await User.countDocuments(filter);
    if (audience.kind === "ids") {
        const found = new Set(await User.find(filter).distinct("student.studentId"));
        const unknown = audience.studentIds.filter((id) => !found.has(id));
        if (unknown.length) {
            const shown = unknown.slice(0, 10).join(", ");
            const more = unknown.length > 10 ? ` and ${unknown.length - 10} more` : "";
            return { count, problem: `No active student with ID: ${shown}${more}` };
        }
    }
    return { count, problem: count === 0 ? "This audience has no one in it" : null };
}

export async function audienceUsers(form: AudienceForm): Promise<UserDocument[]> {
    const target = await resolve(form);
    return target ? User.find(await audienceFilter(target.audience, target.owner)) : [];
}

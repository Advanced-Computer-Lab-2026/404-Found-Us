import type mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { notify } from "../notifications/notify.js";
import { STUDENT_ROLES, User, type UserDocument } from "../users/User.js";
import type { IForm } from "./Form.js";
import { TeamMembership, type ITeamMembership } from "./TeamMembership.js";
import { isInAudience } from "./audience.js";

type Id = mongoose.Types.ObjectId;
type FormDoc = IForm & { _id: Id };
type Row = ITeamMembership & { _id: Id };

/** The students behind the listed IDs, or why one of them cannot be invited. */
export async function resolveTeammates(
    form: FormDoc,
    leader: UserDocument,
    studentIds: string[],
): Promise<{ members: UserDocument[]; problem: string | null }> {
    const members: UserDocument[] = [];
    const fail = (problem: string) => ({ members: [], problem });
    for (const studentId of studentIds) {
        const member = await User.findOne({
            "student.studentId": studentId,
            role: { $in: STUDENT_ROLES },
            isActive: true,
        });
        if (!member || !(await isInAudience(form, member))) {
            return fail(`No student with ID ${studentId} can join this form`);
        }
        if (member._id.equals(leader._id)) return fail("You are already on your own team");
        const taken = await TeamMembership.exists({
            formId: form._id,
            userId: member._id,
            status: "Accepted",
            leaderId: { $ne: leader._id },
        });
        if (taken) return fail(`${studentId} is already in a team`);
        members.push(member);
    }
    return { members, problem: null };
}

/** Makes the team rows match the submitted list. Returns who is newly invited or removed. */
export async function syncTeam(
    session: ClientSession,
    form: FormDoc,
    responseId: Id,
    leader: UserDocument,
    members: UserDocument[],
): Promise<{ invited: Row[]; removed: Row[] }> {
    const existing = await TeamMembership.find({ responseId }).session(session);
    const wanted = new Set([leader, ...members].map((user) => String(user._id)));
    const removed = existing.filter((row) => !wanted.has(String(row.userId)));
    await TeamMembership.deleteMany({ _id: { $in: removed.map((row) => row._id) } }, { session });

    const have = new Set(existing.map((row) => String(row.userId)));
    const added = [leader, ...members].filter((user) => !have.has(String(user._id)));
    const rows = await TeamMembership.create(
        added.map((user) => ({
            formId: form._id,
            responseId,
            leaderId: leader._id,
            leaderName: leader.fullName,
            userId: user._id,
            studentId: user.student?.studentId ?? "",
            fullName: user.fullName,
            status: user._id.equals(leader._id) ? "Accepted" : "Pending",
        })),
        { session, ordered: true },
    );
    return { invited: rows.filter((row) => row.status === "Pending"), removed };
}

const link = (form: FormDoc) => ({ kind: "form", id: form.publicId });

export async function notifyInvited(form: FormDoc, rows: Row[]): Promise<void> {
    for (const row of rows) {
        await notify(row.userId, {
            type: "REQUEST",
            title: "Team invitation",
            body: `${row.leaderName} invited you to their team in "${form.title}". Open the form to accept or decline.`,
            link: link(form),
            event: `form-team-invite:${row._id}`,
        });
    }
}

export async function notifyRemoved(form: FormDoc, rows: Row[]): Promise<void> {
    for (const row of rows) {
        await notify(row.userId, {
            type: "REQUEST",
            title: "Removed from a team",
            body: `${row.leaderName} removed you from their team in "${form.title}".`,
            link: link(form),
            event: `form-team-removed:${row._id}`,
        });
    }
}

export async function notifyReply(form: FormDoc, row: Row): Promise<void> {
    const accepted = row.status === "Accepted";
    await notify(row.leaderId, {
        type: "REQUEST",
        title: accepted ? "Invitation accepted" : "Invitation declined",
        body: `${row.fullName} ${accepted ? "joined" : "will not join"} your team in "${form.title}".`,
        link: link(form),
        event: `form-team-reply:${row._id}:${row.status}`,
    });
}

/** Once someone has a team, their other open invitations are answered with a no. */
export async function declineOtherInvites(form: FormDoc, userId: Id): Promise<void> {
    const pending = await TeamMembership.find({ formId: form._id, userId, status: "Pending" });
    for (const row of pending) {
        row.status = "Declined";
        await row.save();
        await notifyReply(form, row);
    }
}

/** What the fill-in page needs to show about teams for one person. */
export async function teamState(form: FormDoc, userId: Id) {
    const mine = await TeamMembership.find({ formId: form._id, userId });
    const joined = mine.find((row) => row.status === "Accepted" && !row.leaderId.equals(userId));
    const members = await TeamMembership.find({
        formId: form._id,
        leaderId: userId,
        userId: { $ne: userId },
    });
    return {
        joined: joined ? { id: String(joined._id), leaderName: joined.leaderName } : null,
        invitations: mine
            .filter((row) => row.status === "Pending")
            .map((row) => ({ id: String(row._id), leaderName: row.leaderName })),
        members: members.map(({ studentId, fullName, status }) => ({
            studentId,
            fullName,
            status,
        })),
    };
}

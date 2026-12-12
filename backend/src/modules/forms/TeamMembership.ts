import mongoose from "mongoose";

export const MEMBERSHIP_STATUSES = ["Pending", "Accepted", "Declined"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/** One person's place in the team of one response. The submitter has a row too. */
export interface ITeamMembership {
    formId: mongoose.Types.ObjectId;
    responseId: mongoose.Types.ObjectId;
    leaderId: mongoose.Types.ObjectId;
    leaderName: string;
    userId: mongoose.Types.ObjectId;
    studentId: string;
    fullName: string;
    status: MembershipStatus;
}

const user = { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true };

const teamMembershipSchema = new mongoose.Schema<ITeamMembership>(
    {
        formId: { type: mongoose.Schema.Types.ObjectId, ref: "Form", required: true },
        responseId: { type: mongoose.Schema.Types.ObjectId, ref: "FormResponse", required: true },
        leaderId: user,
        leaderName: { type: String, required: true },
        userId: user,
        studentId: { type: String, default: "" },
        fullName: { type: String, required: true },
        status: { type: String, enum: MEMBERSHIP_STATUSES, required: true },
    },
    { timestamps: true },
);

teamMembershipSchema.index({ responseId: 1, userId: 1 }, { unique: true });
// Nobody is in two teams of the same form: the database refuses a second accepted place.
teamMembershipSchema.index(
    { formId: 1, userId: 1 },
    { unique: true, partialFilterExpression: { status: "Accepted" } },
);

export const TeamMembership = mongoose.model<ITeamMembership>(
    "TeamMembership",
    teamMembershipSchema,
);

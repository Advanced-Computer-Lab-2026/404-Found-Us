import type { ClientSession, Types } from "mongoose";
import { EarnTask, PointsLedger, TaskSubmission } from "../rewards/rewards.models.js";
import { STUDENT_ROLES, type UserDocument } from "../users/User.js";
import { isClosed, type IForm } from "./Form.js";

type RewardForm = IForm & { _id: Types.ObjectId };

/** Forms owns the questions, audience and lifecycle; Rewards owns points and vouchers. */
export async function syncFormRewardTask(form: RewardForm, session: ClientSession) {
    if (!form.rewardPoints) {
        await EarnTask.updateOne({ formId: form._id }, { $set: { isActive: false } }, { session });
        return null;
    }
    return EarnTask.findOneAndUpdate(
        { formId: form._id },
        {
            $set: {
                formPublicId: form.publicId,
                type: "survey",
                title: form.title,
                description: form.description,
                points: form.rewardPoints,
                questions: [],
                isActive: form.status === "Published" && !isClosed(form),
                ...(form.closesAt ? { endsAt: form.closesAt } : {}),
            },
            ...(!form.closesAt ? { $unset: { endsAt: 1 } } : {}),
        },
        { session, upsert: true, returnDocument: "after", runValidators: true },
    );
}

/** Called inside the response transaction: a student earns points once per form. */
export async function awardFormReward(
    form: RewardForm,
    user: UserDocument,
    session: ClientSession,
) {
    if (!form.rewardPoints || !STUDENT_ROLES.some((role) => role === user.role)) return 0;
    const task = await EarnTask.findOne({ formId: form._id }).session(session);
    if (!task || !task.isActive) throw new Error("This form's reward task is unavailable");
    if (await TaskSubmission.exists({ task: task._id, student: user._id }).session(session))
        return 0;
    const [submission] = await TaskSubmission.create(
        [
            {
                task: task._id,
                student: user._id,
                status: "approved",
                pointsAwarded: form.rewardPoints,
            },
        ],
        { session },
    );
    await PointsLedger.create(
        [
            {
                student: user._id,
                delta: form.rewardPoints,
                reason: `Survey: ${form.title}`,
                refType: "task",
                refId: submission!._id,
            },
        ],
        { session },
    );
    return form.rewardPoints;
}

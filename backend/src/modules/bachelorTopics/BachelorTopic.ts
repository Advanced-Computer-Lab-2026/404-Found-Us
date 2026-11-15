import mongoose, { Schema } from "mongoose";

const topicSchema = new Schema(
    {
        course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
        term: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
        title: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, default: "", trim: true, maxlength: 2000 },
        supervisor: { type: Schema.Types.ObjectId, ref: "User", required: true },
        capacity: { type: Number, required: true, min: 1, validate: Number.isInteger },
        assignedCount: { type: Number, default: 0, min: 0 },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true, optimisticConcurrency: true },
);
topicSchema.index({ course: 1, term: 1, title: 1 }, { unique: true });
export const BachelorTopic = mongoose.model("BachelorTopic", topicSchema);

const assignmentSchema = new Schema(
    {
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        term: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
        topic: { type: Schema.Types.ObjectId, ref: "BachelorTopic", required: true },
        assignedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    },
    { timestamps: true },
);
assignmentSchema.index({ student: 1, term: 1 }, { unique: true });
export const BachelorTopicAssignment = mongoose.model("BachelorTopicAssignment", assignmentSchema);

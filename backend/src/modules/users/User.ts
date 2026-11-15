
import mongoose, { type HydratedDocument } from "mongoose";

export type StudentRole = "Normal Student" | "Advising Student";
export type StaffRole = "Administrator" | "Coordinator" | "Advisor" | "Instructor";
export type UserRole = StaffRole | StudentRole;

export const STUDENT_ROLES: readonly StudentRole[] = ["Normal Student", "Advising Student"];
export const STAFF_ROLES: readonly StaffRole[] = ["Administrator", "Coordinator", "Advisor", "Instructor"];
export const ALL_ROLES: readonly UserRole[] = [...STAFF_ROLES, ...STUDENT_ROLES];

export function isStudentRole(role: UserRole): role is StudentRole {
    return (STUDENT_ROLES as readonly string[]).includes(role);
}

export const NORMAL_STUDENT_WORKFLOW_STATUSES = [
    "Schedule Assigned",
    "Swap Request Open",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
] as const;

export const ADVISING_STUDENT_WORKFLOW_STATUSES = [
    "Not Started",
    "Draft",
    "Ready for Student Review",
    "Change Request Pending",
    "Pending Approval",
    "Awaiting Payment Choice",
    "Deferred to Next Installment",
    "Ready to Process",
    "Processed",
    "Reopened",
] as const;

export interface IStudentWorkflow {
    status: string;
    termId?: mongoose.Types.ObjectId;
    blockingStep?: string;
    pendingRequestTypes?: string[];
    updatedAt?: Date;
}

export interface IAdvisorHistory {
    advisorId: mongoose.Types.ObjectId;
    assignedBy: mongoose.Types.ObjectId;
    assignedAt: Date;
    unassignedAt?: Date;
}

export interface IStudentProfile {
    studentId: string;
    studentType: "Normal" | "Advising";
    major: "CS" | "DMET";
    majorDeclared?: boolean;
    isTransferStudent?: boolean;
    currentSemester: number;
    academicStanding: "Good Academic Standing" | "Probation";
    assignedAdvisorId?: mongoose.Types.ObjectId;
    assignedScheduleId?: mongoose.Types.ObjectId | null;
    workflow: IStudentWorkflow;
    advisorHistory?: IAdvisorHistory[];
    advisingReasons?: string[];
    gpa?: number;
    completedHours?: number;
    walletBalance?: number;
    probationWarningSentAt?: Date;
}

export interface IAdvisorMembership {
    addedAt: Date;
    addedBy: mongoose.Types.ObjectId;
    removedAt?: Date;
    removedBy?: mongoose.Types.ObjectId;
}

export interface IAdvisorProfile {
    inAdvisingSystem: boolean;
    membership: IAdvisorMembership[];
}

export interface IUser {
    email: string;
    password: string;
    fullName: string;
    searchName: string;
    role: UserRole;
    isActive: boolean;
    student?: IStudentProfile;
    advisor?: IAdvisorProfile;
}

export type UserDocument = HydratedDocument<IUser>;

const advisorMembershipSchema = new mongoose.Schema<IAdvisorMembership>(
    {
        addedAt: { type: Date, default: Date.now, required: true },
        addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        removedAt: { type: Date },
        removedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    },
    { _id: false },
);

const advisorProfileSchema = new mongoose.Schema<IAdvisorProfile>(
    {
        inAdvisingSystem: { type: Boolean, default: false },
        membership: { type: [advisorMembershipSchema], default: [] },
    },
    { _id: false },
);

const advisorHistorySchema = new mongoose.Schema<IAdvisorHistory>(
    {
        advisorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        assignedAt: { type: Date, default: Date.now, required: true },
        unassignedAt: { type: Date },
    },
    { _id: false },
);

const studentWorkflowSchema = new mongoose.Schema<IStudentWorkflow>(
    {
        status: {
            type: String,
            required: true,
        },
        termId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicTerm" },
        blockingStep: { type: String },
        pendingRequestTypes: { type: [String], default: [] },
        updatedAt: { type: Date, default: Date.now },
    },
    { _id: false },
);

const studentProfileSchema = new mongoose.Schema<IStudentProfile>(
    {
        studentId: {
            type: String,
            match: /^\d{2}-\d{5}$/,
            unique: true,
            sparse: true,
            required: true,
        },
        studentType: {
            type: String,
            enum: ["Normal", "Advising"],
            required: true,
        },
        major: {
            type: String,
            enum: ["CS", "DMET"],
            required: true,
        },
        majorDeclared: {
            type: Boolean,
            default: true,
        },
        isTransferStudent: {
            type: Boolean,
            default: false,
        },
        currentSemester: {
            type: Number,
            min: 1,
            max: 10,
            required: true,
        },
        academicStanding: {
            type: String,
            enum: ["Good Academic Standing", "Probation"],
            default: "Good Academic Standing",
            required: true,
        },
        assignedAdvisorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        assignedScheduleId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StandardSchedule",
        },
        workflow: {
            type: studentWorkflowSchema,
            required: true,
        },
        advisorHistory: {
            type: [advisorHistorySchema],
            default: [],
        },
        advisingReasons: {
            type: [String],
            default: [],
        },
        gpa: {
            type: Number,
            min: 0.7,
            max: 5.0,
        },
        completedHours: {
            type: Number,
            min: 0,
            default: 0,
        },
        walletBalance: {
            type: Number,
            default: 0,
        },
        probationWarningSentAt: {
            type: Date,
        },
    },
    { _id: false },
);

const userSchema = new mongoose.Schema<IUser>(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            validate: {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                validator: function (this: any, email: string) {
                    const re = isStudentRole(this.role)
                        ? /^[^@]+@student\.guc\.edu\.eg$/i
                        : /^[^@]+@guc\.edu\.eg$/i;
                    return re.test(email);
                },
                message: "Email domain does not match the account's role",
            },
        },
        password: {
            type: String,
            required: true,
            select: false,
        },
        fullName: {
            type: String,
            required: true,
            trim: true,
        },
        searchName: {
            type: String,
            lowercase: true,
            trim: true,
            index: true,
        },
        role: {
            type: String,
            required: true,
            enum: ALL_ROLES,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        student: {
            type: studentProfileSchema,
            required: function (this: IUser) {
                return isStudentRole(this.role);
            },
        },
        advisor: {
            type: advisorProfileSchema,
        },
    },
    { timestamps: true },
);

userSchema.pre("save", function (this: UserDocument) {
    if (this.isModified("fullName") || !this.searchName) {
        this.searchName = this.fullName.toLowerCase().trim();
    }
});

export const User = mongoose.model<IUser>("User", userSchema);

import { apiRequest } from "./client.ts";

export interface BachelorTopic {
    _id: string;
    course: { _id: string; courseCode: string; courseName: string } | null;
    term: { _id: string; name: string; isActive: boolean } | null;
    supervisor: { _id: string; fullName: string; email: string; isActive: boolean } | null;
    title: string;
    description: string;
    capacity: number;
    assignedCount: number;
    isActive: boolean;
}
export interface TopicOptions {
    courses: { _id: string; courseCode: string; courseName: string }[];
    terms: { _id: string; name: string; isActive: boolean }[];
    supervisors: { _id: string; fullName: string; email: string }[];
}
export interface TopicInput {
    courseId: string;
    termId: string;
    supervisorId: string;
    title: string;
    description: string;
    capacity: number;
    isActive: boolean;
}
export interface StudentTopic {
    assignment: { _id: string; topic: BachelorTopic | null } | null;
    topics: BachelorTopic[];
    projectCourseId: string | null;
    termId: string;
    canAssign: boolean;
}
export const getTopicOptions = () => apiRequest<TopicOptions>("/bachelor-topics/options");
export const getTopics = (courseId?: string) =>
    apiRequest<BachelorTopic[]>(
        `/bachelor-topics${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`,
    );
export const saveTopic = (data: TopicInput, id?: string) =>
    apiRequest<BachelorTopic>(`/bachelor-topics${id ? `/${id}` : ""}`, {
        method: id ? "PUT" : "POST",
        body: data,
    });
export const getStudentTopic = (studentId: string, termId?: string) =>
    apiRequest<StudentTopic>(
        `/bachelor-topics/students/${encodeURIComponent(studentId)}${termId ? `?termId=${encodeURIComponent(termId)}` : ""}`,
    );
export const assignBachelorTopic = (studentId: string, topicId: string) =>
    apiRequest(`/bachelor-topics/students/${encodeURIComponent(studentId)}/assignment`, {
        method: "PUT",
        body: { topicId },
    });
export const removeBachelorTopic = (studentId: string, termId: string) =>
    apiRequest(
        `/bachelor-topics/students/${encodeURIComponent(studentId)}/assignment?termId=${encodeURIComponent(termId)}`,
        { method: "DELETE" },
    );
export const getTopicStudents = (topicId: string) =>
    apiRequest<
        {
            _id: string;
            student: { fullName: string; email: string; student: { studentId: string } } | null;
        }[]
    >(`/bachelor-topics/${topicId}/students`);

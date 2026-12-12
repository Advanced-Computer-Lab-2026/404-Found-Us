import mongoose from "mongoose";
import { FormResponse } from "./FormResponse.js";

const { GridFSBucket, ObjectId } = mongoose.mongo;
type Id = mongoose.Types.ObjectId;

interface FileOwner {
    formId: Id;
    userId: Id;
    questionId: string;
}

/** Uploads are kept in the database (GridFS), next to the responses that point at them. */
function bucket() {
    return new GridFSBucket(mongoose.connection.db!, { bucketName: "formFiles" });
}

export async function saveFile(name: string, content: Buffer, owner: FileOwner): Promise<string> {
    const upload = bucket().openUploadStream(name, { metadata: owner });
    await new Promise<void>((resolve, reject) => {
        upload.once("finish", () => resolve()).once("error", reject);
        upload.end(content);
    });
    return String(upload.id);
}

export async function findFiles(filter: Record<string, unknown>) {
    return bucket().find(filter).toArray();
}

export async function findFile(fileId: string) {
    const [file] = await findFiles({ _id: new ObjectId(fileId) });
    return file;
}

export function readFile(fileId: string) {
    return bucket().openDownloadStream(new ObjectId(fileId));
}

/** Drops this person's earlier uploads for a question that no response ended up using. */
export async function pruneUploads(owner: FileOwner, keep: string): Promise<void> {
    const files = await findFiles({
        "metadata.formId": owner.formId,
        "metadata.userId": owner.userId,
        "metadata.questionId": owner.questionId,
    });
    const responses = await FormResponse.find({ formId: owner.formId, userId: owner.userId });
    const used = new Set(responses.map((response) => response.answers[owner.questionId]));
    for (const file of files) {
        const id = String(file._id);
        if (id !== keep && !used.has(id)) await bucket().delete(file._id);
    }
}

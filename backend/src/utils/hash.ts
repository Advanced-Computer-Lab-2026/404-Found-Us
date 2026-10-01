import bcrypt from "bcrypt";

const SALT_ROUNDS = 10;

export const hashSecret = (plain: string): Promise<string> => bcrypt.hash(plain, SALT_ROUNDS);
export const verifySecret = (plain: string, hash: string): Promise<boolean> =>
    bcrypt.compare(plain, hash);

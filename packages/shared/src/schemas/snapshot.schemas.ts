import { z } from "zod";
import { nameSchema } from "./common.schemas";

export const createSnapshotSchema = z.object({
  name: nameSchema,
});

export const renameSnapshotSchema = z.object({
  name: nameSchema,
});

export type CreateSnapshotInput = z.infer<typeof createSnapshotSchema>;
export type RenameSnapshotInput = z.infer<typeof renameSnapshotSchema>;

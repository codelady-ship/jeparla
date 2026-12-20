import { z } from "zod";

/** Body of POST /admin/intake/{storeId}/photos-done: the newest photo the admin saw. */
export const photosDone = z.object({ until: z.iso.datetime({ offset: true }) });

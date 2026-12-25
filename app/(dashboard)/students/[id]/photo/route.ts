import { eq } from "drizzle-orm";
import { getAccess } from "@/src/modules/identity/rbac/access";
import { canViewStudent } from "@/src/modules/students/queries";
import { db } from "@/src/shared/db/client";
import { studentPhotos, students } from "@/src/shared/db/schema";

/**
 * A student's photo, only for people who may see the student. Private cache only:
 * the photo URL carries ?v=<updated time>, so a new photo shows at once.
 */
export async function GET(_req: Request, ctx: RouteContext<"/students/[id]/photo">) {
  const { id } = await ctx.params;
  const access = await getAccess();
  if (!access) return new Response(null, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const [row] = await db
    .select({ branchId: students.branchId, contentType: studentPhotos.contentType, data: studentPhotos.data })
    .from(studentPhotos)
    .innerJoin(students, eq(students.id, studentPhotos.studentId))
    .where(eq(studentPhotos.studentId, id));
  if (!row || !canViewStudent(access, row)) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.contentType,
      "Content-Length": String(row.data.length),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}

import AuditLog from "@/app/models/AuditLog";

export async function writeAuditLog({
  actorId,
  actorRole,
  action,
  resourceType,
  resourceId,
  metadata = {},
}) {
  await AuditLog.create({
    actorId,
    actorRole,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    metadata,
  });
}

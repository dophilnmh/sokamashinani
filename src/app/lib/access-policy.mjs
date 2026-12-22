import { USER_ROLES } from "./roles.js";

export function accountCanSignIn({ accountStatus, emailVerifiedAt }) {
  return accountStatus === "active" && Boolean(emailVerifiedAt);
}

export function roleHasPermission(
  role,
  permission,
  permissions = [],
  permissionOverrides = null
) {
  if (role === USER_ROLES.SYSTEM_OWNER) return true;
  if (Array.isArray(permissionOverrides)) {
    return permissionOverrides.includes(permission);
  }
  return permissions.includes(permission);
}

export function canAccessOrganization({
  userId,
  userRole,
  ownerId,
  membershipRole,
  manage = false,
}) {
  if (userRole === USER_ROLES.SYSTEM_OWNER || String(userId) === String(ownerId)) {
    return true;
  }
  if (!membershipRole) return false;
  return !manage || membershipRole === "organization_manager";
}

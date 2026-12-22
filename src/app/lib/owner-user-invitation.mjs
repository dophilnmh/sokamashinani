import { USER_ROLES } from "./roles.js";

const INVITATION_ASSIGNMENTS = {
  [USER_ROLES.SYSTEM_OWNER]: {
    accountRole: USER_ROLES.SYSTEM_OWNER,
    requestedRole: null,
    organizationRole: null,
    requiresOrganization: false,
  },
  [USER_ROLES.TOURNAMENT_ORGANIZER]: {
    accountRole: USER_ROLES.TOURNAMENT_ORGANIZER,
    requestedRole: null,
    organizationRole: "organization_manager",
    requiresOrganization: false,
  },
  [USER_ROLES.TEAM_MANAGER]: {
    accountRole: USER_ROLES.TEAM_MANAGER,
    requestedRole: null,
    organizationRole: USER_ROLES.TEAM_MANAGER,
    requiresOrganization: true,
  },
  [USER_ROLES.MATCH_OFFICIAL]: {
    accountRole: USER_ROLES.MATCH_OFFICIAL,
    requestedRole: null,
    organizationRole: USER_ROLES.MATCH_OFFICIAL,
    requiresOrganization: true,
  },
  [USER_ROLES.SPORTS_MEDIA]: {
    accountRole: USER_ROLES.PUBLIC_VISITOR,
    requestedRole: USER_ROLES.SPORTS_MEDIA,
    organizationRole: null,
    requiresOrganization: false,
  },
  [USER_ROLES.PUBLIC_VISITOR]: {
    accountRole: USER_ROLES.PUBLIC_VISITOR,
    requestedRole: null,
    organizationRole: null,
    requiresOrganization: false,
  },
};

export function resolveOwnerUserInvitation(role) {
  const assignment = INVITATION_ASSIGNMENTS[role];
  return assignment ? { ...assignment } : null;
}

export function getOwnerCreatableRoles() {
  return Object.keys(INVITATION_ASSIGNMENTS);
}

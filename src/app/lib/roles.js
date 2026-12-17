export const USER_ROLES = {
  SYSTEM_OWNER: "system_owner",
  TOURNAMENT_ORGANIZER: "tournament_organizer",
  TEAM_MANAGER: "team_manager",
  MATCH_OFFICIAL: "match_official",
  SPORTS_MEDIA: "sports_media",
  PUBLIC_VISITOR: "public_visitor",
};

export const ALL_PERMISSIONS = [
  "users:read",
  "users:manage",
  "roles:manage",
  "settings:manage",
  "audit:read",
  "packages:manage",
  "payments:manage",
  "organizations:read",
  "organizations:create",
  "organizations:manage",
  "tournaments:read",
  "tournaments:manage",
  "tournaments:approve",
  "teams:manage",
  "matches:read",
  "matches:manage",
  "media:apply",
  "media:read",
  "media:manage",
];

export const ROLE_DEFINITIONS = [
  {
    key: USER_ROLES.SYSTEM_OWNER,
    label: "System Owner",
    permissions: ALL_PERMISSIONS,
  },
  {
    key: USER_ROLES.TOURNAMENT_ORGANIZER,
    label: "Tournament Organizer",
    permissions: [
      "organizations:read",
      "organizations:create",
      "organizations:manage",
      "tournaments:read",
      "tournaments:manage",
    ],
  },
  {
    key: USER_ROLES.TEAM_MANAGER,
    label: "Team Manager",
    permissions: ["organizations:read", "tournaments:read", "teams:manage"],
  },
  {
    key: USER_ROLES.MATCH_OFFICIAL,
    label: "Match Official",
    permissions: ["organizations:read", "tournaments:read", "matches:read", "matches:manage"],
  },
  {
    key: USER_ROLES.SPORTS_MEDIA,
    label: "Sports Media/Broadcaster",
    permissions: [
      "organizations:read",
      "tournaments:read",
      "media:apply",
      "media:read",
    ],
  },
  {
    key: USER_ROLES.PUBLIC_VISITOR,
    label: "Public Visitor",
    permissions: ["media:apply", "media:read"],
  },
];

export const ORGANIZATION_ROLES = [
  "organization_manager",
  USER_ROLES.TEAM_MANAGER,
  USER_ROLES.MATCH_OFFICIAL,
  USER_ROLES.SPORTS_MEDIA,
];

export const DASHBOARD_PATHS = {
  [USER_ROLES.SYSTEM_OWNER]: "/owner",
  [USER_ROLES.TOURNAMENT_ORGANIZER]: "/organizer",
  [USER_ROLES.TEAM_MANAGER]: "/team-manager",
  [USER_ROLES.MATCH_OFFICIAL]: "/match-official",
  [USER_ROLES.SPORTS_MEDIA]: "/sports-media",
  [USER_ROLES.PUBLIC_VISITOR]: "/visitor",
};

export async function ensureRoleDefinitions(Role) {
  await Role.bulkWrite(
    ROLE_DEFINITIONS.map(({ key, label, permissions }) => ({
      updateOne: {
        filter: { key },
        update: {
          $setOnInsert: {
            key,
            label,
            permissions,
            systemManaged: true,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  );
}

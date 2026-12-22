export const adminRoleNames = {
  auditor: "审计员",
  operator: "运营管理员",
  superadmin: "业务超级管理员",
} as const;

export type AdminRole = keyof typeof adminRoleNames;
export type SessionRole = AdminRole | "legacy" | null;
export type AssignableRole = Exclude<AdminRole, "superadmin">;

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && Object.hasOwn(adminRoleNames, value);
}

export function canOpenAdminPage(role: SessionRole, path: string) {
  if (!role) return false;
  if (path === "/invitations") return role === "operator" || role === "superadmin" || role === "legacy";
  if (path === "/admin-accounts") return role === "superadmin";
  if (role === "auditor") return ["/audit", "/profile", "/home-letters", "/api-docs"].includes(path);
  return true;
}

export interface AdminAccount {
  id: string;
  account: string;
  displayName: string;
  status: "active" | "disabled";
  role: AdminRole;
  revision: number;
}

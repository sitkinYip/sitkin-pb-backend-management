import type { AuthProvider } from "@refinedev/core";
import type PocketBase from "pocketbase";
import { ADMIN_HOME, ADMIN_LOGIN } from "./admin-routing.ts";
import { isAdminRole, type AdminAccount, type SessionRole } from "./admin-roles.ts";

export function storedRole(pb: PocketBase): SessionRole {
  const record = pb.authStore.record;
  if (!pb.authStore.isValid || record?.collectionName !== "game_admins") return null;
  return isAdminRole(record.adminRole) || record.adminRole === "legacy" ? record.adminRole : null;
}

export function storeAdminIdentity(pb: PocketBase, token: string, me: Pick<AdminAccount, "id" | "displayName"> & { role?: unknown }) {
  const record = pb.authStore.record;
  if (pb.authStore.token !== token || record?.collectionName !== "game_admins" || record.id !== me.id)
    throw new Error("登录状态已变化");
  if (me.role !== undefined && !isAdminRole(me.role)) throw new Error("后台账号角色无效");
  const role = me.role ?? "legacy";
  if (typeof me.displayName !== "string") throw new Error("后台账号资料无效");
  if (record.displayName !== me.displayName || record.adminRole !== role)
    pb.authStore.save(token, { ...record, displayName: me.displayName, adminRole: role });
  return role;
}

export function createAdminAuthProvider(pb: PocketBase): AuthProvider {
  async function verify(token: string) {
    const me = await pb.send<AdminAccount>("/api/questions/v1/admin/me", { method: "GET", requestKey: null });
    return storeAdminIdentity(pb, token, me);
  }
  return {
    login: async ({ account, password }) => {
      let token = pb.authStore.token;
      try {
        if (typeof account !== "string" || !account.trim())
          throw new Error("请输入管理员账号");
        const session = await pb
          .collection("game_admins")
          .authWithPassword(account.trim().toLowerCase(), password);
        token = session.token;
        const role = await verify(token);
        return {
          success: true,
          redirectTo: role === "auditor" ? "/audit" : ADMIN_HOME,
        };
      } catch (error) {
        if (pb.authStore.token === token) pb.authStore.clear();
        const err = error as Error;
        return {
          success: false,
          error: {
            name: "LoginError",
            message: err.message || "账号或密码错误",
          },
        };
      }
    },
    logout: async () => {
      pb.authStore.clear();
      return {
        success: true,
        redirectTo: ADMIN_LOGIN,
      };
    },
    check: async () => {
      if (
        pb.authStore.isValid &&
        pb.authStore.record?.collectionName === "game_admins"
      ) {
        const token = pb.authStore.token;
        try {
          await verify(token);
          return { authenticated: true };
        } catch {
          if (pb.authStore.token === token) pb.authStore.clear();
        }
      }

      return {
        authenticated: false,
        redirectTo: ADMIN_LOGIN,
      };
    },
    getPermissions: async () => storedRole(pb),
    getIdentity: async () => {
      if (pb.authStore.isValid && pb.authStore.model) {
        return {
          ...pb.authStore.model,
          name: pb.authStore.model.displayName || pb.authStore.model.account,
          avatar: pb.authStore.model.avatar
            ? pb.files.getUrl(pb.authStore.model, pb.authStore.model.avatar)
            : undefined,
        };
      }
      return null;
    },
    onError: async (error) => {
      if (error.statusCode === 401 || error.status === 401)
        return { logout: true, redirectTo: ADMIN_LOGIN, error };
      return { error };
    },
  };
}

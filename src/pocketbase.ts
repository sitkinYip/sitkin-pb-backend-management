import PocketBase, { LocalAuthStore } from "pocketbase";
import { alistSession } from "./services/alist-session";

export const pb = new PocketBase(
  import.meta.env.VITE_POCKET_BASE_HOST || "https://api.sitkin.top",
  new LocalAuthStore("questions-admin:v1:auth"),
);

export const subscribeAdminSession = (notify: () => void) => pb.authStore.onChange(notify);

// On a shared workstation, a new business administrator must connect their own AList account.
function resourceOwner() {
  const admin = pb.authStore.record;
  return pb.authStore.isValid && admin?.collectionName === "game_admins" && admin.adminRole !== "auditor" ? admin.id : null;
}
if (typeof window !== "undefined") pb.authStore.onChange(() => alistSession.bindOwner(resourceOwner), true);

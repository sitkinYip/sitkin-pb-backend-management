import { useSyncExternalStore } from "react";
import { alistSession } from "../../services/alist-session";

export const useAlistSession = () =>
  useSyncExternalStore(alistSession.subscribe, alistSession.snapshot);

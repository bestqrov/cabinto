import { AsyncLocalStorage } from "node:async_hooks";

export interface TenantStore {
  clinicId: string;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function getClinicId(): string | undefined {
  return tenantStorage.getStore()?.clinicId;
}

/** Exécute fn dans le contexte d'une clinique (utile pour les scripts / cron). */
export function runAsClinic<T>(clinicId: string, fn: () => T): T {
  return tenantStorage.run({ clinicId: String(clinicId) }, fn);
}

import multer from "multer";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import { tenantStorage } from "../libs/tenantContext";

const base = multer({ storage: multer.memoryStorage() });

// Multer rappelle next() depuis des événements de flux : on restaure le
// contexte de la clinique pour que les requêtes Mongoose restent filtrées.
function keepTenant(mw: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const store = tenantStorage.getStore();
    mw(req, res, (err?: any) =>
      store ? tenantStorage.run(store, () => next(err)) : next(err)
    );
  };
}

export const upload = {
  single: (name: string) => keepTenant(base.single(name)),
  array: (name: string, max?: number) => keepTenant(base.array(name, max)),
  fields: (fields: multer.Field[]) => keepTenant(base.fields(fields)),
  none: () => keepTenant(base.none()),
};

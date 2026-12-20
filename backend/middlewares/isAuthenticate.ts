import type { Request, Response, NextFunction } from "express";
import User from "../models/User";
import Clinic, { isClinicActive } from "../models/Clinic";
import { verifyToken } from "../libs/token";
import { tenantStorage } from "../libs/tenantContext";

declare global {
  namespace Express {
    interface Request {
      user: any;
      clinic?: any;
      clinicId?: string;
    }
  }
}

export async function isAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const cookieToken = req.cookies?.token;
    const authHeader = req.headers.authorization;
    const headerToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : null;

    const token = cookieToken || headerToken;

    if (!token) {
      return res.status(401).json({ error: "غير مصرح بك" });
    }

    const decoded = verifyToken(token);

    if (!decoded) {
      return res.status(401).json({ error: "رمز تحقق غير صالح" });
    }

    // Recherche hors contexte tenant : l'utilisateur détermine sa clinique
    const user = await User.findById(decoded._id).select("-password");

    if (!user) {
      return res.status(404).json({ error: "المستخدم غير موجود" });
    }
    req.user = user;

    // Le super-admin de la plateforme n'est rattaché à aucune clinique
    if (user.role === "SuperAdmin") {
      return next();
    }

    const clinicId = (user as any).clinicId;
    if (!clinicId) {
      return res
        .status(403)
        .json({ error: "Compte non rattaché à un cabinet", code: "NO_CLINIC" });
    }

    const clinic = await Clinic.findById(clinicId);
    if (!isClinicActive(clinic)) {
      return res.status(402).json({
        error: "Abonnement expiré ou cabinet suspendu",
        code: "SUBSCRIPTION_INACTIVE",
      });
    }

    req.clinic = clinic;
    req.clinicId = String(clinicId);

    // Toute la suite de la requête s'exécute dans le contexte de la clinique
    tenantStorage.run({ clinicId: String(clinicId) }, () => next());
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "حدث خطأ في طرف خادم" });
  }
}

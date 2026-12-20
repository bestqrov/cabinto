import { Router } from "express";
import { isAuthenticate } from "../middlewares/isAuthenticate";
import { authorizeRoles } from "../middlewares/authorizeRoles";
import { Role } from "../libs/role.enum";
import { listClinics, updateClinic } from "../controllers/platform.controller";

const router = Router();
router.use(isAuthenticate, authorizeRoles(Role.SuperAdmin));

router.get("/clinics", listClinics);
router.put("/clinics/:id", updateClinic);

export default router;

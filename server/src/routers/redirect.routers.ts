import { Router } from "express";
import { RedirectController } from "../controllers/redirect.controller.js";

const router = Router();

router.get("/", RedirectController.getAll);
router.post("/", RedirectController.create);
router.post("/sync", RedirectController.syncAll);
router.post("/track", RedirectController.trackClick);
router.put("/:id", RedirectController.update);
router.delete("/:id", RedirectController.remove);

export default router;

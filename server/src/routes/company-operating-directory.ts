import { Router } from "express";
import { notFound, unprocessable } from "../errors.js";
import { loadCompanyOperatingDirectory } from "../services/company-operating-directory.js";
import { assertBoard, assertCompanyAccess } from "./authz.js";

export function companyOperatingDirectoryRoutes(): Router {
  const router = Router();
  router.get("/companies/:companyId/operating-directory", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertBoard(req);
    assertCompanyAccess(req, companyId);
    const result = await loadCompanyOperatingDirectory(companyId);
    if (result.status === "disabled" || result.status === "missing") {
      throw notFound("Company operating directory is not available");
    }
    if (result.status === "invalid") {
      throw unprocessable("Company operating directory could not be read");
    }
    res.setHeader("cache-control", "private, no-store");
    res.json(result.directory);
  });
  return router;
}

import type { Request, Response, NextFunction } from "express";

export function requireBearerToken(req: Request, res: Response, next: NextFunction): void {
  const expectedToken = process.env.SCDC_PLAYWRIGHT_SERVICE_TOKEN;

  if (!expectedToken) {
    res.status(500).json({
      success: false,
      status: "server_misconfigured",
      message: "SCDC_PLAYWRIGHT_SERVICE_TOKEN is not configured"
    });
    return;
  }

  const authHeader = req.header("authorization") || "";
  const prefix = "Bearer ";
  const providedToken = authHeader.startsWith(prefix) ? authHeader.slice(prefix.length).trim() : "";

  if (!providedToken || providedToken !== expectedToken) {
    res.status(401).json({
      success: false,
      status: "unauthorized",
      message: "Unauthorized"
    });
    return;
  }

  next();
}

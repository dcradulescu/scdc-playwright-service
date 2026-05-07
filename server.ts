import "dotenv/config";
import express, { type Request, type Response } from "express";
import { z } from "zod";
import { requireBearerToken } from "./auth.js";
import { searchScdc } from "./scdc-search.js";

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(express.json({ limit: "25mb" }));

const SearchSchema = z.object({
  candidate_id: z.number().int().nonnegative(),
  first_name: z.string().trim(),
  last_name: z.string().trim().min(1),
  date_of_birth: z.string().nullable().optional(),
  state: z.string().trim().default("SC"),
  request_id: z.string().optional()
}).refine((data) => data.first_name.length > 0 || data.last_name.length > 0, {
  message: "At least first_name or last_name must be provided"
});

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "scdc-playwright-service",
    timestamp: new Date().toISOString(),
    version: "1.0.0"
  });
});

app.post("/search-scdc", requireBearerToken, async (req: Request, res: Response) => {
  const parsed = SearchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      status: "invalid_request",
      message: "Invalid request body",
      issues: parsed.error.issues
    });
    return;
  }

  try {
    const result = await searchScdc(parsed.data);
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({
      success: false,
      source_type: "scdc_inmate_search",
      status: "error",
      message: "Service-level crash",
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`scdc-playwright-service listening on port ${port}`);
});

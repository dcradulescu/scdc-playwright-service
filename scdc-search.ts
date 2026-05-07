import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import type {
  ScdcDiagnostics,
  ScdcSearchRequest,
  ScdcSearchResponse,
  ScreenshotEvidence,
  ScdcResultRow,
  ScdcDetail
} from "./types.js";

const OFFICIAL_URL = "https://public.doc.state.sc.us/scdc-public/";
const MAX_SCREENSHOTS = 15;

const LIMITATIONS = [
  "SCDC inmate search covers public information for inmates currently sentenced to and incarcerated in SCDC, generally as of midnight the previous day.",
  "It does not replace county Public Index searches, OIG exclusions, CNA Registry, Sex Offender Registry, or full criminal background checks.",
  "Name-only searches may produce false positives or false negatives."
];

function nowIso(): string {
  return new Date().toISOString();
}

function blankDiagnostics(): ScdcDiagnostics {
  return {
    official_url: OFFICIAL_URL,
    final_url: "",
    page_title: "",
    browser: "chromium",
    wait_strategy: "domcontentloaded",
    basic_button_clicked: false,
    first_name_focused: false,
    first_name_typed: false,
    last_name_focused: false,
    last_name_typed: false,
    submit_clicked: false,
    enter_fallback_used: false,
    no_result_text_found: false,
    match_cards_found: false,
    detail_page_opened: false,
    duration_ms: 0,
    errors: []
  };
}

async function capture(page: Page, screenshots: ScreenshotEvidence[], label: string): Promise<void> {
  if (screenshots.length >= MAX_SCREENSHOTS) return;
  try {
    const buffer = await page.screenshot({ fullPage: true, type: "png", timeout: 5000 });
    screenshots.push({
      label,
      mime_type: "image/png",
      base64: buffer.toString("base64"),
      timestamp: nowIso()
    });
  } catch (error) {
    // Screenshot failures are diagnostic, not fatal.
  }
}

async function firstVisible(locators: Locator[]): Promise<Locator | null> {
  for (const locator of locators) {
    const count = await locator.count().catch(() => 0);
    for (let i = 0; i < count; i += 1) {
      const item = locator.nth(i);
      if (await item.isVisible().catch(() => false)) return item;
    }
  }
  return null;
}

async function findTextInputByOrder(page: Page, order: number): Promise<Locator | null> {
  const inputs = page.locator("input:visible").filter({ hasNot: page.locator("[type='hidden']") });
  const count = await inputs.count().catch(() => 0);
  const visibleInputs: Locator[] = [];
  for (let i = 0; i < count; i += 1) {
    const input = inputs.nth(i);
    const type = (await input.getAttribute("type").catch(() => "")) || "";
    if (["", "text", "search"].includes(type.toLowerCase()) && await input.isVisible().catch(() => false)) {
      visibleInputs.push(input);
    }
  }
  return visibleInputs[order] || null;
}

async function findFirstNameInput(page: Page): Promise<Locator | null> {
  return await firstVisible([
    page.getByPlaceholder(/first name/i),
    page.getByLabel(/first name/i),
    page.locator("input[name*='first' i]"),
    page.locator("input[id*='first' i]")
  ]) || await findTextInputByOrder(page, 2) || await findTextInputByOrder(page, 0);
}

async function findLastNameInput(page: Page): Promise<Locator | null> {
  return await firstVisible([
    page.getByPlaceholder(/last name/i),
    page.getByLabel(/last name/i),
    page.locator("input[name*='last' i]"),
    page.locator("input[id*='last' i]")
  ]) || await findTextInputByOrder(page, 3) || await findTextInputByOrder(page, 1);
}

async function findSubmitButton(page: Page): Promise<Locator | null> {
  return await firstVisible([
    page.getByRole("button", { name: /submit|search/i }),
    page.locator("button:has-text('Submit')"),
    page.locator("button:has-text('Search')"),
    page.locator("input[type='submit']"),
    page.locator("[role='button']:has-text('Submit')"),
    page.locator("[role='button']:has-text('Search')")
  ]);
}

async function clickBasicIfVisible(page: Page, diagnostics: ScdcDiagnostics, screenshots: ScreenshotEvidence[]): Promise<void> {
  const basic = await firstVisible([
    page.getByRole("button", { name: /^basic$/i }),
    page.locator("button:has-text('Basic')"),
    page.locator("[role='button']:has-text('Basic')")
  ]);

  if (basic) {
    await basic.click({ timeout: 3000 });
    diagnostics.basic_button_clicked = true;
    await page.waitForTimeout(1500);
    await capture(page, screenshots, "basic_clicked");
  }
}

async function typeHuman(locator: Locator, value: string): Promise<void> {
  await locator.click({ timeout: 5000 });
  await locator.fill("");
  await locator.type(value, { delay: 45 });
}

async function getBodyText(page: Page): Promise<string> {
  return await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
}

function hasNoResultText(text: string): boolean {
  return /failed to return any results|no results|no records|no inmates found/i.test(text);
}

function hasAccessGateText(text: string): boolean {
  return /captcha|recaptcha|access denied|login|unauthorized|forbidden|security check|verification code/i.test(text);
}

async function parseResults(page: Page): Promise<ScdcResultRow[]> {
  const cards = page.locator("text=/COE Register|COE UnRegister|Results/i");
  const bodyText = await getBodyText(page);
  if (!/Results/i.test(bodyText) || !/COE Register|COE UnRegister/i.test(bodyText)) {
    return [];
  }

  const resultRows: ScdcResultRow[] = [];
  const possibleCards = page.locator("div, mat-card, .card").filter({ hasText: /COE Register|COE UnRegister/i });
  const count = Math.min(await possibleCards.count().catch(() => 0), 25);

  for (let i = 0; i < count; i += 1) {
    const card = possibleCards.nth(i);
    const raw = (await card.innerText().catch(() => "")).trim();
    if (!raw || raw.length < 10) continue;
    if (resultRows.some((r) => r.raw_text === raw)) continue;

    const scdcMatch = raw.match(/\b0{2,}\d{3,}\b|\b\d{6,}\b/);
    const nameLine = raw.split("\n").map((s) => s.trim()).find((s) => /,/.test(s));

    resultRows.push({
      name: nameLine,
      scdc_id: scdcMatch?.[0],
      raw_text: raw
    });
  }

  if (resultRows.length === 0 && /Results/i.test(bodyText)) {
    // Fallback: return a single raw result block if cards were hard to isolate.
    const excerpt = bodyText.slice(bodyText.indexOf("Results"), bodyText.indexOf("Results") + 2000);
    if (/COE Register|COE UnRegister/i.test(excerpt)) {
      resultRows.push({ raw_text: excerpt });
    }
  }

  return resultRows;
}

async function clickFirstResult(page: Page): Promise<boolean> {
  const candidates = [
    page.locator("text=/\\b\\d{6,}\\b/").first(),
    page.locator("div, mat-card, .card").filter({ hasText: /COE Register|COE UnRegister/i }).first(),
    page.locator("a").filter({ hasText: /\d{6,}|WOODS|SMITH/i }).first()
  ];

  for (const candidate of candidates) {
    if (await candidate.isVisible().catch(() => false)) {
      await candidate.click({ timeout: 5000 });
      await page.waitForTimeout(3000);
      return true;
    }
  }

  return false;
}

async function parseDetail(page: Page): Promise<ScdcDetail | null> {
  const text = await getBodyText(page);
  if (!/INMATE SEARCH DETAIL REPORT|INMATE DESCRIPTION|CURRENT OFFENSES/i.test(text)) {
    return null;
  }

  const lines = text.split("\n").map((s) => s.trim()).filter(Boolean);
  const findValue = (label: string): string | undefined => {
    const regex = new RegExp(`${label}\\s*:?\\s*(.+)`, "i");
    const line = lines.find((l) => regex.test(l));
    return line?.match(regex)?.[1]?.trim();
  };

  const currentOffenses: string[] = [];
  const offenseIndex = lines.findIndex((l) => /CURRENT OFFENSES/i.test(l));
  if (offenseIndex >= 0) {
    for (const line of lines.slice(offenseIndex + 1, offenseIndex + 30)) {
      if (/ESCAPES|DISCIPLINARY|MOVEMENT|EARNED/i.test(line)) break;
      if (line.length > 3) currentOffenses.push(line);
    }
  }

  return {
    inmate_name: lines.find((l) => /,\s*[A-Z]/.test(l) && /\(\d+\)/.test(l)) || undefined,
    scdc_id: findValue("SCDC ID"),
    sid: findValue("SID"),
    sex: findValue("SEX"),
    race: findValue("RACE"),
    height: findValue("HEIGHT"),
    weight: findValue("WEIGHT"),
    age: findValue("AGE"),
    admission_date: findValue("ADMISSION DATE"),
    institution: findValue("LOCATION"),
    offender_type: findValue("OFFENDER TYPE"),
    projected_release_date: findValue("PROJECTED RELEASE DATE"),
    current_offenses: currentOffenses,
    raw_detail_text: text.slice(0, 12000)
  };
}

function baseResponse(req: ScdcSearchRequest, diagnostics: ScdcDiagnostics, screenshots: ScreenshotEvidence[]): ScdcSearchResponse {
  return {
    success: true,
    source_type: "scdc_inmate_search",
    source_name: "SCDC Inmate Search",
    candidate_id: req.candidate_id,
    request_id: req.request_id,
    search_inputs: {
      first_name: req.first_name,
      last_name: req.last_name,
      date_of_birth: req.date_of_birth ?? null,
      state: req.state || "SC"
    },
    status: "unknown_page_state",
    registry_search_success: false,
    registry_match_found: false,
    manual_review_required: true,
    overall_risk_level: "review",
    result_summary: "Manual verification required - SCDC page state could not be confidently classified.",
    result_count: 0,
    results: [],
    detail: null,
    screenshots,
    diagnostics,
    limitations: LIMITATIONS
  };
}

export async function searchScdc(request: ScdcSearchRequest): Promise<ScdcSearchResponse> {
  const start = Date.now();
  const diagnostics = blankDiagnostics();
  const screenshots: ScreenshotEvidence[] = [];
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;

  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });
    context = await browser.newContext({
      viewport: { width: 1280, height: 1600 },
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome Safari/537.36"
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);

    await page.goto(OFFICIAL_URL, { waitUntil: "domcontentloaded", timeout: 10000 });
    await page.waitForTimeout(1500);

    diagnostics.final_url = page.url();
    diagnostics.page_title = await page.title().catch(() => "");

    await capture(page, screenshots, "initial_page_loaded");
    await clickBasicIfVisible(page, diagnostics, screenshots);

    const bodyBefore = await getBodyText(page);
    if (hasAccessGateText(bodyBefore)) {
      await capture(page, screenshots, "access_gate_detected");
      const response = baseResponse(request, diagnostics, screenshots);
      response.status = "blocked_by_access_gate";
      response.result_summary = "Manual verification required - SCDC access gate detected.";
      return response;
    }

    const firstNameInput = await findFirstNameInput(page);
    const lastNameInput = await findLastNameInput(page);

    if (!firstNameInput || !lastNameInput) {
      await capture(page, screenshots, "form_fields_not_found");
      const response = baseResponse(request, diagnostics, screenshots);
      response.status = "unknown_page_state";
      response.result_summary = "Manual verification required - SCDC form fields could not be located.";
      return response;
    }

    await typeHuman(firstNameInput, request.first_name);
    diagnostics.first_name_focused = true;
    diagnostics.first_name_typed = true;
    await capture(page, screenshots, "first_name_filled");

    await typeHuman(lastNameInput, request.last_name);
    diagnostics.last_name_focused = true;
    diagnostics.last_name_typed = true;
    await capture(page, screenshots, "last_name_filled");

    const submit = await findSubmitButton(page);
    if (submit) {
      try {
        await submit.click({ timeout: 5000 });
        diagnostics.submit_clicked = true;
      } catch (error) {
        await lastNameInput.click();
        await page.keyboard.press("Enter");
        diagnostics.enter_fallback_used = true;
      }
    } else {
      await lastNameInput.click();
      await page.keyboard.press("Enter");
      diagnostics.enter_fallback_used = true;
    }

    await page.waitForTimeout(4000);
    await capture(page, screenshots, "results_or_no_results_page");

    const bodyAfter = await getBodyText(page);
    const response = baseResponse(request, diagnostics, screenshots);

    if (hasNoResultText(bodyAfter)) {
      diagnostics.no_result_text_found = true;
      await capture(page, screenshots, "no_results_page");
      response.status = "no_match";
      response.registry_search_success = true;
      response.registry_match_found = false;
      response.manual_review_required = false;
      response.overall_risk_level = "clear";
      response.result_summary = "No current SCDC inmate match found for applicant search inputs.";
      response.result_count = 0;
      response.results = [];
      return response;
    }

    const results = await parseResults(page);
    if (results.length > 0) {
      diagnostics.match_cards_found = true;
      await capture(page, screenshots, "search_results_with_matches");
      response.status = results.length === 1 ? "match_found" : "multiple_possible_matches";
      response.registry_search_success = true;
      response.registry_match_found = true;
      response.manual_review_required = true;
      response.overall_risk_level = "review";
      response.result_summary = "Possible current SCDC inmate match found. Manual verification required.";
      response.result_count = results.length;
      response.results = results;

      const detailOpened = await clickFirstResult(page);
      diagnostics.detail_page_opened = detailOpened;
      if (detailOpened) {
        await capture(page, screenshots, "inmate_detail_page_1");
        for (let i = 2; i <= 6; i += 1) {
          await page.mouse.wheel(0, 1100);
          await page.waitForTimeout(700);
          await capture(page, screenshots, `inmate_detail_page_${i}`);
        }
        response.detail = await parseDetail(page);
      }

      return response;
    }

    await capture(page, screenshots, "unknown_page_state");
    response.status = "unknown_page_state";
    response.result_summary = "Manual verification required - SCDC page state could not be confidently classified.";
    return response;
  } catch (error) {
    diagnostics.errors.push(error instanceof Error ? error.message : String(error));
    const response = baseResponse(request, diagnostics, screenshots);
    response.success = false;
    response.status = /timeout/i.test(diagnostics.errors.join(" ")) ? "technical_timeout" : "error";
    response.result_summary = response.status === "technical_timeout"
      ? "Manual verification required - SCDC Playwright automation timed out."
      : "Manual verification required - SCDC Playwright automation encountered an error.";
    return response;
  } finally {
    diagnostics.duration_ms = Date.now() - start;
    await page?.close().catch(() => {});
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}

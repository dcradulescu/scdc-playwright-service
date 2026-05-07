export type ScdcStatus =
  | "no_match"
  | "match_found"
  | "multiple_possible_matches"
  | "blocked_by_access_gate"
  | "unknown_page_state"
  | "technical_timeout"
  | "error";

export type RiskLevel = "clear" | "informational" | "review" | "high_review" | "unknown";

export interface ScdcSearchRequest {
  candidate_id: number;
  first_name: string;
  last_name: string;
  date_of_birth?: string | null;
  state?: string;
  request_id?: string;
}

export interface ScreenshotEvidence {
  label: string;
  mime_type: "image/png";
  base64: string;
  timestamp: string;
}

export interface ScdcResultRow {
  name?: string;
  scdc_id?: string;
  sid?: string;
  age?: string;
  sex?: string;
  race?: string;
  institution?: string;
  raw_text: string;
  detail_href?: string;
}

export interface ScdcDetail {
  inmate_name?: string;
  scdc_id?: string;
  sid?: string;
  sex?: string;
  race?: string;
  height?: string;
  weight?: string;
  age?: string;
  admission_date?: string;
  institution?: string;
  offender_type?: string;
  projected_release_date?: string;
  current_offenses?: string[];
  disciplinary_sanctions?: string[];
  movement?: string[];
  raw_detail_text: string;
}

export interface ScdcDiagnostics {
  official_url: string;
  final_url: string;
  page_title: string;
  browser: "chromium";
  wait_strategy: "domcontentloaded";
  basic_button_clicked: boolean;
  first_name_focused: boolean;
  first_name_typed: boolean;
  last_name_focused: boolean;
  last_name_typed: boolean;
  submit_clicked: boolean;
  enter_fallback_used: boolean;
  no_result_text_found: boolean;
  match_cards_found: boolean;
  detail_page_opened: boolean;
  duration_ms: number;
  errors: string[];
}

export interface ScdcSearchResponse {
  success: boolean;
  source_type: "scdc_inmate_search";
  source_name: "SCDC Inmate Search";
  candidate_id: number;
  request_id?: string;
  search_inputs: {
    first_name: string;
    last_name: string;
    date_of_birth: string | null;
    state: string;
  };
  status: ScdcStatus;
  registry_search_success: boolean;
  registry_match_found: boolean;
  manual_review_required: boolean;
  overall_risk_level: RiskLevel;
  result_summary: string;
  result_count: number;
  results: ScdcResultRow[];
  detail: ScdcDetail | null;
  screenshots: ScreenshotEvidence[];
  diagnostics: ScdcDiagnostics;
  limitations: string[];
}

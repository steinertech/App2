import { dbConnect } from './util-db-client.js';
import { type AlertDto, AlertEnum } from '../../dto/shared/alert-dto.js';
import type { ApiResponseDto } from '../../dto/shared/api-response-dto.js';
import type { ApiRequestDto, Language } from '../../dto/shared/api-request-dto.js';
import { languageFromRequest } from './util-i18n.js';

export const VERSION_SERVER = '1.23';

/** Origins (scheme, host and port) App.Web is deployed at: the only ones domainName accepts and corsHeaders reflects. */
const ORIGIN_LIST = ['https://app2-9a9d-three.vercel.app', 'https://app3-web.vercel.app'];

/** Origins of local development (App.Web's vite dev server), allowed only when running locally: vercel dev sets VERCEL_ENV 'development', deployments 'preview' or 'production'. */
const ORIGIN_LIST_LOCAL = ['http://localhost:5173'];

/** ORIGIN_LIST, ORIGIN_LIST_LOCAL when running locally, and the comma separated origins of the ORIGIN_ALLOWLIST env var (to add one, e.g. of a preview deployment, without a code change; an entry that is not a URL is ignored). */
const originAllowSet = new Set<string>([
  ...ORIGIN_LIST,
  ...(process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview' ? [] : ORIGIN_LIST_LOCAL),
  ...(process.env.ORIGIN_ALLOWLIST ?? '').split(',').map((value) => headerOrigin(value.trim())).filter((value) => value !== undefined),
]);

/**
 * Hostname of the request's Origin header, else of its Referer header (an opaque Origin "null", e.g. of a sandboxed iframe, or an unparsable one counts as missing); throws if neither gives one, so no request lands in a shared fallback domain,
 * and throws if that origin is not in the allowlist (originAllowSet), so no request lands in the domain of an unknown origin.
 * Security: it is the root of every sector key, including the one SessionDto is looked up in. The sessionId cookie is SameSite=None, so a cross-site request does carry the cookie; corsHeaders reflects only allowed origins,
 * and a request from any other origin is rejected here (or, if it claims an allowed one, it is not a browser, so it has no victim's cookie). Keep deriving the domain from Origin (never from Host or X-Forwarded-Host).
 * The allowlist does not authenticate: a non-browser client can still send an allowed Origin; it only keeps unknown origins from creating domains.
 */
export function domainName(request: Request): string {
  const origin = headerOrigin(request.headers.get('origin')) ?? headerOrigin(request.headers.get('referer'));
  if (origin === undefined) throw new Error('Request has no valid Origin or Referer header!');
  if (!originAllowSet.has(origin)) throw new Error('Request origin is not allowed!');
  return new URL(origin).hostname;
}

/** Origin (e.g. "https://example.com" or "http://localhost:5173") of an Origin or Referer header value; undefined if missing, opaque ("null") or not a URL with a hostname. */
function headerOrigin(value: string | null): string | undefined {
  if (!value || value === 'null' || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.hostname && url.origin !== 'null' ? url.origin : undefined;
}

export function titleCase(text?: string): string | undefined {
  if (text === undefined) return undefined;
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Zero based column index to Excel column name (0 → A, 25 → Z, 26 → AA, 51 → AZ). */
export function indexToColumnNameExcel(value: number): string {
  if (!Number.isInteger(value) || value < 0) throw new Error(`Invalid column index ${value}!`);
  let result = '';
  for (let index = value + 1; index > 0; index = Math.floor((index - 1) / 26)) {
    result = String.fromCharCode(65 + ((index - 1) % 26)) + result;
  }
  return result;
}

/** Excel column name to zero based column index (A → 0, Z → 25, AA → 26, AZ → 51). Case insensitive. */
export function indexFromColumnNameExcel(value: string): number {
  if (!/^[A-Za-z]+$/.test(value)) throw new Error(`Invalid column name ${value}!`);
  let result = 0;
  for (const char of value.toUpperCase()) {
    result = result * 26 + (char.charCodeAt(0) - 64);
  }
  return result - 1;
}

export type ApiMethod = 'GET' | 'POST';

/** Reflects the request's Origin with credentials only if it is in the allowlist (see domainName); otherwise sends no Access-Control-Allow-Origin, so the browser blocks a cross-origin response. */
export function corsHeaders(request: Request, method: ApiMethod): Record<string, string> {
  const origin = request.headers.get('origin');
  return {
    ...(origin !== null && originAllowSet.has(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' } : {}),
    'Access-Control-Allow-Methods': `OPTIONS, ${method}`,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

const alertListByRequest = new WeakMap<Request, AlertDto[]>();

/** Queues an alert message; apiHandler sends it to App.Web (ApiResponseDto.alerts), which shows it in NavState. Works from any api/ endpoint. */
export function alertAdd(request: Request, alertEnum: AlertEnum, text: string) {
  const alertList = alertListByRequest.get(request) ?? [];
  alertList.push({ alertEnum, text });
  alertListByRequest.set(request, alertList);
}

const redirectUrlByRequest = new WeakMap<Request, string>();

/**
 * Sets the ONE url App.Web navigates to after this request (a later call overwrites an earlier one); apiHandler sends it.
 * `url` is a language neutral App.Web path such as '/' (App.Web adds the current language prefix).
 */
export function redirectSet(request: Request, url: string) {
  redirectUrlByRequest.set(request, url);
}

const sessionChangedRequests = new WeakSet<Request>();

/** Marks that this request changed the session (e.g. switched project); apiHandler sends ApiResponseDto.isSessionChanged, so App.Web refreshes its NavState bar. */
export function sessionChangedSet(request: Request) {
  sessionChangedRequests.add(request);
}

const requestDtoByRequest = new WeakMap<Request, ApiRequestDto<unknown>>();

/** The endpoint's own request DTO (ApiRequestDto.data) of a POST request, parsed by apiHandler. Use it instead of request.json(). */
export function requestData<T>(request: Request): T {
  const requestDto = requestDtoByRequest.get(request);
  if (requestDto === undefined) throw new Error('Request has no body!');
  return requestDto.data as T;
}

/** App.Web's current language: ApiRequestDto.language, or the Accept-Language header if the request has no body. */
export function requestLanguage(request: Request): Language {
  return requestDtoByRequest.get(request)?.language ?? languageFromRequest(request);
}

/** Result of a handler; apiHandler sends `data` as ApiResponseDto.data, together with the queued alerts and redirect url. */
export interface ApiResult {
  data: unknown;
  status: number;
  headers: Record<string, string>;
}

export function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): ApiResult {
  return { data, status, headers };
}

/**
 * Wraps an api/ endpoint: answers OPTIONS with 204, rejects every method other than `method` with 405,
 * turns a thrown error into a 500 with an Error alert and merges corsHeaders into the response.
 * A POST body is parsed as ApiRequestDto (handlers read it via requestData), adding a Warning alert if its versionClient differs from VERSION_SERVER.
 * A handler's jsonResponse(data, ...) is sent as an ApiResponseDto, which also carries the alerts queued via alertAdd
 * and the url set via redirectSet, and echoes the request's requestCount as responseCount. A handler returning a plain Response (e.g. text) sends it as is, without alerts or redirect url.
 * Export the result as the file's default.
 */
export function apiHandler(method: ApiMethod, handler: (request: Request) => Response | ApiResult | Promise<Response | ApiResult>) {
  return {
    async fetch(request: Request): Promise<Response> {
      const cors = corsHeaders(request, method);
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: cors });
      }
      if (request.method !== method) {
        return new Response(null, { status: 405, headers: { allow: `OPTIONS, ${method}`, ...cors } });
      }
      let result: Response | ApiResult;
      try {
        if (method === 'POST') {
          const requestDto: ApiRequestDto<unknown> = await request.json();
          requestDtoByRequest.set(request, requestDto);
          if (requestDto.versionClient !== VERSION_SERVER) {
            alertAdd(request, AlertEnum.Warning, 'A new version is available, please reload the page.');
          }
          await dbConnect();
        }
        result = await handler(request);
      } catch (error) {
        // Logged for Vercel's function logs; the message reaches App.Web as an Error alert.
        console.error(error);
        alertAdd(request, AlertEnum.Error, error instanceof Error ? error.message : String(error));
        result = jsonResponse(null, 500);
      }
      let response: Response;
      if (result instanceof Response) {
        response = result;
      } else {
        const body: ApiResponseDto<unknown> = { data: result.data ?? null };
        const alertList = alertListByRequest.get(request);
        if (alertList?.length) {
          body.alerts = alertList;
        }
        const redirectUrl = redirectUrlByRequest.get(request);
        if (redirectUrl !== undefined) {
          body.redirectUrl = redirectUrl;
        }
        if (sessionChangedRequests.has(request)) {
          body.isSessionChanged = true;
        }
        const requestCount = requestDtoByRequest.get(request)?.requestCount;
        if (requestCount !== undefined) {
          body.responseCount = requestCount;
        }
        response = new Response(JSON.stringify(body), {
          status: result.status,
          headers: { 'content-type': 'application/json', ...result.headers },
        });
      }
      for (const [name, value] of Object.entries(cors)) {
        response.headers.set(name, value);
      }
      return response;
    },
  };
}

/**
 * Server-side calls to the CaptchaLa API for Node / Edge runtimes.
 *
 *   validate()          checks a pass_token returned by the browser widget.
 *   issueServerToken()  mints a one-time sct_ server token for the widget.
 *
 * Behaviour mirrors the official PHP SDK (captchala/captchala-php 1.2.7).
 *
 * `fetchImpl` lets tests and restricted runtimes inject a fetch function.
 */
export const VALIDATE_URL = 'https://verify.captcha.la/v1/validate';
export const BACKUP_VALIDATE_URL = 'https://fallbackapiv1.captchala.com/api/validate';
export const ISSUE_URL = 'https://verify.captcha.la/v1/server/challenge/issue';
const PFX_OFFLINE = 'offline_';
const PFX_CLIENT = 'client_';
const PFX_CLIENT_WEB = 'co_';
const REQUEST_TIMEOUT_MS = 5000;
const PROBE_TIMEOUT_MS = 2000;
const REACHABLE_CACHE_MS = 30_000;
const UNREACHABLE_CACHE_MS = 5_000;
export const ERROR_CLIENT_ONLY_REJECTED = 'client_only_rejected_api_reachable';
export const ERROR_CLIENT_ONLY_POLICY = 'client_only_rejected_by_policy';
function str(v) {
    if (typeof v === 'string')
        return v;
    if (typeof v === 'number' && Number.isFinite(v))
        return String(v);
    return undefined;
}
function num(v) {
    const n = typeof v === 'string' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}
async function postJson(f, url, appKey, appSecret, body, timeoutMs) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : undefined;
    try {
        const resp = await f(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-App-Key': appKey,
                'X-App-Secret': appSecret,
            },
            body: JSON.stringify(body),
            signal: ctl?.signal,
        });
        let json = null;
        try {
            const parsed = await resp.json();
            json = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        }
        catch {
            json = null;
        }
        return { status: typeof resp.status === 'number' ? resp.status : 0, json };
    }
    catch {
        return null;
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
/** Decode the {code, msg, data} envelope; a code:0 body on a non-2xx status is never success. */
async function request(f, url, appKey, appSecret, body) {
    const raw = await postJson(f, url, appKey, appSecret, body, REQUEST_TIMEOUT_MS);
    if (!raw || !raw.json)
        return null;
    const env = raw.json;
    if (raw.status !== 0 && (raw.status < 200 || raw.status > 299) && env.code === 0) {
        env.code = -1;
        if (!env.msg)
            env.msg = `http_${raw.status}`;
    }
    return env;
}
export function isClientOnlyToken(token) {
    return token.startsWith(PFX_CLIENT) || token.startsWith(PFX_CLIENT_WEB);
}
const probeCache = new Map();
/** @internal Intended for tests. */
export function resetReachabilityCache() {
    probeCache.clear();
}
async function probeReachable(f, url, appKey, appSecret) {
    const now = Date.now();
    const hit = probeCache.get(url);
    if (hit && hit.until > now)
        return hit.reachable;
    // Any HTTP response means reachable; transport errors and timeouts mean unreachable.
    const raw = await postJson(f, url, appKey, appSecret, { pass_token: '', keep_token: true }, PROBE_TIMEOUT_MS);
    const reachable = raw !== null;
    probeCache.set(url, { reachable, until: now + (reachable ? REACHABLE_CACHE_MS : UNREACHABLE_CACHE_MS) });
    return reachable;
}
async function validateClientOnly(opts, f) {
    if (opts.rejectClientOnly) {
        return {
            valid: false, offline: true, clientOnly: true,
            error: ERROR_CLIENT_ONLY_POLICY,
            warning: 'Client-only token rejected: client-only tokens are disabled for this client',
        };
    }
    for (const url of [VALIDATE_URL, BACKUP_VALIDATE_URL]) {
        if (await probeReachable(f, url, opts.appKey, opts.appSecret)) {
            return {
                valid: false, offline: true, clientOnly: true,
                error: ERROR_CLIENT_ONLY_REJECTED,
                warning: 'Client-only token rejected: CaptchaLa API is reachable',
            };
        }
    }
    return {
        valid: true, offline: true, clientOnly: true,
        warning: 'Client-only token accepted: CaptchaLa API unreachable, token cannot be verified server-side',
    };
}
export async function validate(opts) {
    const { appKey, appSecret, token, keepToken = false } = opts;
    const f = opts.fetchImpl ?? fetch;
    if (!token) {
        return { valid: false, offline: false, clientOnly: false, error: 'empty_token' };
    }
    if (isClientOnlyToken(token)) {
        return validateClientOnly(opts, f);
    }
    const isOffline = token.startsWith(PFX_OFFLINE);
    const url = isOffline ? BACKUP_VALIDATE_URL : VALIDATE_URL;
    const payload = await request(f, url, appKey, appSecret, { pass_token: token, keep_token: keepToken });
    if (!payload) {
        return { valid: false, offline: isOffline, clientOnly: false, error: 'request_failed' };
    }
    const code = payload.code ?? -1;
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    if (code === 0 && (data.valid === true || data.ok === true)) {
        return {
            valid: true,
            offline: isOffline,
            clientOnly: false,
            challengeId: str(data.challenge_id),
            action: str(data.action),
            uid: typeof data.uid === 'string' ? data.uid : undefined,
        };
    }
    if (data.degraded) {
        return {
            valid: false,
            offline: isOffline,
            clientOnly: false,
            error: str(data.error),
            degraded: true,
            degradedReason: typeof data.reason === 'string' ? data.reason : 'quota_exhausted',
        };
    }
    return {
        valid: false,
        offline: isOffline,
        clientOnly: false,
        error: str(data.error) ?? str(payload.error) ?? str(payload.msg) ?? 'unknown_error',
    };
}
/**
 * Issue a one-time server token (sct_...) for the given action. Call this
 * server-side when rendering the widget and pass the token to the browser
 * as `data-server-token` / `serverToken`. The app secret never leaves the server.
 */
export async function issueServerToken(opts) {
    if (!opts.action) {
        return { ok: false, error: 'invalid_action', message: 'action is required' };
    }
    const body = { action: opts.action, ttl: opts.ttl ?? 300 };
    if (opts.maxUses !== undefined)
        body.max_uses = opts.maxUses;
    const payload = await request(opts.fetchImpl ?? fetch, ISSUE_URL, opts.appKey, opts.appSecret, body);
    if (!payload) {
        return { ok: false, error: 'request_failed', message: 'transport error' };
    }
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    const token = str(data.server_token);
    if (payload.code === 0 && token) {
        return {
            ok: true,
            serverToken: token,
            expiresIn: num(data.expires_in),
            issuedAt: num(data.issued_at),
        };
    }
    return {
        ok: false,
        error: str(payload.error) ?? str(data.error) ?? 'unknown_error',
        message: str(payload.msg) ?? str(payload.message),
    };
}

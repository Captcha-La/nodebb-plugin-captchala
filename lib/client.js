'use strict';

/**
 * lib/client - server-side CaptchaLa calls for NodeBB.
 *
 * Token validation and server-token issuing are done by the shared
 * saas-app-core helpers (validate / issueServerToken), vendored into
 * vendor/saas-app-core/ by build.sh.
 *
 * The client IP is never sent to the API.
 */

const path = require('path');
const { pathToFileURL } = require('url');

const winston = require.main.require('winston');
const meta    = require.main.require('./src/meta');

const SETTINGS_KEY = 'captchala';
const SETTINGS_TTL_MS = 30 * 1000;
const CORE_PATH = path.join(__dirname, '..', 'vendor', 'saas-app-core', 'validate.mjs');

let settingsCache = null;
let settingsCachedAt = 0;
let coreP = null;

function loadCore() {
	if (!coreP) {
		coreP = import(pathToFileURL(CORE_PATH).href).catch((err) => {
			coreP = null;
			throw err;
		});
	}
	return coreP;
}

function isOn(v) {
	return v === 'on' || v === true || v === 'true' || v === 1 || v === '1';
}

function normaliseSettings(raw) {
	const flag = (v) => (v === undefined || v === '' ? true : isOn(v));
	return {
		appKey:          String(raw.app_key || '').trim(),
		appSecret:       String(raw.app_secret || '').trim(),
		lang:            String(raw.lang || '').trim(),
		// Forms are protected unless explicitly switched off.
		protectLogin:    flag(raw.protect_login),
		protectRegister: flag(raw.protect_register),
		protectPost:     flag(raw.protect_post),
		skipAdmins:      flag(raw.skip_admins),
	};
}

async function getSettings() {
	const now = Date.now();
	if (settingsCache && (now - settingsCachedAt) < SETTINGS_TTL_MS) {
		return settingsCache;
	}
	const raw = await meta.settings.get(SETTINGS_KEY);
	settingsCache = normaliseSettings(raw || {});
	settingsCachedAt = now;
	return settingsCache;
}

function invalidateSettingsCache() {
	settingsCache = null;
	settingsCachedAt = 0;
}

function isConfigured(cfg) {
	return !!(cfg && cfg.appKey && cfg.appSecret);
}

/**
 * validate(token) -> { valid, error?, ... }
 * Exactly one call per protected request; the token is consumed.
 */
async function validate(token) {
	const cfg = await getSettings();
	if (!isConfigured(cfg)) {
		return { valid: false, error: 'config_missing' };
	}
	if (!token) {
		return { valid: false, error: 'empty_token' };
	}
	const core = await loadCore();
	return core.validate({
		appKey:    cfg.appKey,
		appSecret: cfg.appSecret,
		token:     String(token),
	});
}

/**
 * issueServerToken(action) -> 'sct_...' or '' on failure.
 */
async function issueServerToken(action) {
	const cfg = await getSettings();
	if (!isConfigured(cfg)) return '';
	try {
		const core = await loadCore();
		const res = await core.issueServerToken({
			appKey:    cfg.appKey,
			appSecret: cfg.appSecret,
			action:    action,
			ttl:       300,
			maxUses:   3,
		});
		if (res.ok && res.serverToken) return res.serverToken;
		winston.warn('[plugin/captchala] server token issue failed: ' + (res.error || 'unknown_error'));
	} catch (err) {
		winston.warn('[plugin/captchala] server token issue failed: ' + err.message);
	}
	return '';
}

/**
 * errorMessage(code) - language key shown to the visitor.
 */
function errorMessage(code) {
	switch (code) {
		case 'empty_token':         return '[[captchala:errors.empty]]';
		case 'token_consumed':      return '[[captchala:errors.token_consumed]]';
		case 'token_expired':       return '[[captchala:errors.token_expired]]';
		case 'rate_limit':          return '[[captchala:errors.rate_limit]]';
		case 'request_failed':
		case 'service_unavailable': return '[[captchala:errors.service_unavailable]]';
		case 'config_missing':      return '[[captchala:errors.config_missing]]';
		default:                    return '[[captchala:errors.generic]]';
	}
}

module.exports = {
	SETTINGS_KEY,
	getSettings,
	invalidateSettingsCache,
	isConfigured,
	validate,
	issueServerToken,
	errorMessage,
};

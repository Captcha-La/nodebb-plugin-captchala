'use strict';

/**
 * nodebb-plugin-captchala
 *
 * Adds the CaptchaLa challenge to the NodeBB login, registration, new topic
 * and reply forms. Every protected submission is validated on the server:
 *
 *   filter:login.check       -> login form (local strategy)
 *   filter:register.check    -> registration form
 *   filter:topic.post        -> new topic (posted directly)
 *   filter:topic.reply       -> reply (posted directly)
 *   filter:post-queue.save   -> new topic / reply that goes to the post queue
 *
 * The widget is rendered with a one-time server token (sct_) issued on the
 * server; the browser receives the app key and the server token only.
 *
 * License: GPL-3.0-or-later
 */

const winston      = require.main.require('winston');
const routeHelpers = require.main.require('./src/routes/helpers');
const privileges   = require.main.require('./src/privileges');

const client = require('./lib/client');

const ACTIONS = {
	LOGIN:      'login',
	REGISTER:   'register',
	FORUM_POST: 'forum_post',
};

const TOKEN_FIELD = 'captchala_token';

const plugin = module.exports;

// ---------------------------------------------------------------------------
// init / admin
// ---------------------------------------------------------------------------

plugin.init = async function init(params) {
	const { router } = params;

	routeHelpers.setupAdminPageRoute(router, '/admin/plugins/captchala', (req, res) => {
		res.render('admin/plugins/captchala', { title: 'CaptchaLa' });
	});

	// Fresh server token for a widget mounted in the browser (composer, or a
	// retry after a failed login / registration attempt).
	router.get('/api/captchala/server-token', async (req, res) => {
		res.set('Cache-Control', 'no-store');
		try {
			const action = String(req.query.action || '');
			const cfg = await client.getSettings();
			if (!client.isConfigured(cfg)) {
				return res.json({ enabled: false });
			}
			let enabled = false;
			if (action === ACTIONS.LOGIN) enabled = cfg.protectLogin;
			else if (action === ACTIONS.REGISTER) enabled = cfg.protectRegister;
			else if (action === ACTIONS.FORUM_POST) enabled = cfg.protectPost && !(await skipForUid(cfg, req.uid));
			if (!enabled) {
				return res.json({ enabled: false });
			}
			const serverToken = await client.issueServerToken(action);
			if (!serverToken) {
				return res.status(503).json({ enabled: true, error: 'issue_failed' });
			}
			return res.json({ enabled: true, appKey: cfg.appKey, lang: cfg.lang, action, serverToken });
		} catch (err) {
			winston.warn('[plugin/captchala] server-token route failed: ' + err.message);
			return res.status(500).json({ error: 'server_error' });
		}
	});
};

plugin.addAdminNav = async function addAdminNav(header) {
	header.plugins = header.plugins || [];
	header.plugins.push({
		route: '/plugins/captchala',
		icon:  'fa-shield',
		name:  'CaptchaLa',
	});
	return header;
};

plugin.onSettingsSet = function onSettingsSet(data) {
	if (data && data.plugin === client.SETTINGS_KEY) {
		client.invalidateSettingsCache();
	}
};

// ---------------------------------------------------------------------------
// render hooks
// ---------------------------------------------------------------------------

plugin.renderLoginCaptcha = async function renderLoginCaptcha(data) {
	const cfg = await client.getSettings();
	if (client.isConfigured(cfg) && cfg.protectLogin) {
		await addFormEntry(data, 'loginFormEntry', ACTIONS.LOGIN, cfg);
	}
	return data;
};

plugin.renderRegisterCaptcha = async function renderRegisterCaptcha(data) {
	const cfg = await client.getSettings();
	if (client.isConfigured(cfg) && cfg.protectRegister) {
		await addFormEntry(data, 'regFormEntry', ACTIONS.REGISTER, cfg);
	}
	return data;
};

// ---------------------------------------------------------------------------
// validation hooks
// ---------------------------------------------------------------------------

plugin.checkLogin = async function checkLogin(data) {
	const cfg = await client.getSettings();
	if (!client.isConfigured(cfg) || !cfg.protectLogin) return data;
	await requireValidToken(data && data.req && data.req.body);
	return data;
};

plugin.checkRegister = async function checkRegister(data) {
	const cfg = await client.getSettings();
	if (!client.isConfigured(cfg) || !cfg.protectRegister) return data;
	await requireValidToken(data && data.req && data.req.body);
	return data;
};

// filter:topic.post / filter:topic.reply receive the request body fields.
// Posts approved from the queue (fromQueue) were checked when queued, and
// posts created internally (no request attached) are not visitor input.
plugin.checkPost = async function checkPost(data) {
	if (!data || data.fromQueue || !data.req) return data;
	await checkPostPayload(data);
	return data;
};

plugin.checkQueuedPost = async function checkQueuedPost(payload) {
	const data = payload && payload.data;
	if (!data || data.fromQueue || !data.req) return payload;
	if (payload.type !== 'topic' && payload.type !== 'reply') return payload;
	await checkPostPayload(data);
	return payload;
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

async function checkPostPayload(data) {
	const cfg = await client.getSettings();
	if (!client.isConfigured(cfg) || !cfg.protectPost) return;
	if (await skipForUid(cfg, data.uid)) return;
	await requireValidToken(data);
	// The token must not be stored with the post.
	delete data[TOKEN_FIELD];
}

async function requireValidToken(body) {
	const token = pickToken(body);
	let result;
	try {
		result = await client.validate(token);
	} catch (err) {
		winston.warn('[plugin/captchala] validate failed: ' + err.message);
		result = { valid: false, error: 'request_failed' };
	}
	if (!result || !result.valid) {
		throw new Error(client.errorMessage(result && result.error));
	}
}

async function skipForUid(cfg, uid) {
	if (!cfg.skipAdmins || !uid || parseInt(uid, 10) <= 0) return false;
	try {
		return !!(await privileges.users.isAdministrator(uid));
	} catch (_) {
		return false;
	}
}

function pickToken(body) {
	if (!body || typeof body !== 'object') return '';
	return String(body[TOKEN_FIELD] || '').trim();
}

function escAttr(v) {
	return String(v)
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

async function addFormEntry(data, listName, action, cfg) {
	// When issuing fails here the browser asks /api/captchala/server-token
	// again on submit, so the form never renders without a protection.
	const serverToken = await client.issueServerToken(action);
	const html =
		'<div class="captchala-nodebb" data-captchala-nodebb="1"' +
		' data-app-key="' + escAttr(cfg.appKey) + '"' +
		' data-server-token="' + escAttr(serverToken) + '"' +
		' data-action="' + escAttr(action) + '"' +
		(cfg.lang ? ' data-lang="' + escAttr(cfg.lang) + '"' : '') +
		'></div>' +
		'<input type="hidden" name="' + TOKEN_FIELD + '" value="">';
	data.templateData = data.templateData || {};
	data.templateData[listName] = data.templateData[listName] || [];
	data.templateData[listName].push({
		label:     '',
		html:      html,
		styleName: 'captchala',
	});
}

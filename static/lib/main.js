'use strict';

/**
 * CaptchaLa for NodeBB - browser side.
 *
 * Login / registration: the challenge opens when the visitor presses the
 * form's submit button; the pass token is written to the hidden
 * captchala_token field and NodeBB's own submit handler then runs as usual.
 *
 * New topic / reply: the challenge opens when the composer is submitted and
 * the pass token travels with the composer data.
 *
 * Each attempt uses a fresh server token; the server validates the pass
 * token on every protected request.
 */

(function () {
	const LOADER_URL = 'https://cdn.captcha-cdn.net/captchala-loader.js';
	const TOKEN_FIELD = 'captchala_token';

	let sdkPromise = null;

	function loadSdk() {
		if (window.Captchala && window.Captchala.init) return Promise.resolve(window.Captchala);
		if (sdkPromise) return sdkPromise;
		sdkPromise = new Promise(function (resolve, reject) {
			function boot() {
				if (typeof window.loadCaptchala !== 'function') {
					reject(new Error('captchala_unavailable'));
					return;
				}
				window.loadCaptchala(function () {
					if (window.Captchala && window.Captchala.init) resolve(window.Captchala);
					else reject(new Error('captchala_unavailable'));
				});
			}
			if (typeof window.loadCaptchala === 'function') {
				boot();
				return;
			}
			const s = document.createElement('script');
			s.src = LOADER_URL;
			s.async = true;
			s.onload = boot;
			s.onerror = function () { reject(new Error('captchala_unavailable')); };
			document.head.appendChild(s);
		}).catch(function (err) {
			sdkPromise = null;
			throw err;
		});
		return sdkPromise;
	}

	function fetchServerToken(action) {
		const base = (window.config && window.config.relative_path) || '';
		return fetch(base + '/api/captchala/server-token?action=' + encodeURIComponent(action), {
			credentials: 'same-origin',
			headers: { Accept: 'application/json' },
		}).then(function (r) {
			return r.json().catch(function () { return {}; });
		}).then(function (info) {
			if (info && info.enabled && !info.serverToken) throw new Error('issue_failed');
			return info || {};
		});
	}

	// Opens a popup challenge; resolves with the pass token.
	function runChallenge(info) {
		return loadSdk().then(function (Captchala) {
			return new Promise(function (resolve, reject) {
				const host = document.createElement('div');
				host.style.display = 'none';
				document.body.appendChild(host);
				let settled = false;
				let inst = null;
				function finish(err, token) {
					if (settled) return;
					settled = true;
					setTimeout(function () {
						try { if (inst) inst.destroy(); } catch (e) { /* ignore */ }
						host.remove();
					}, 0);
					if (err) reject(err);
					else resolve(token);
				}
				const cfg = {
					appKey: info.appKey,
					serverToken: info.serverToken,
					action: info.action,
					product: 'popup',
				};
				if (info.lang) cfg.lang = info.lang;
				inst = Captchala.init(cfg)
					.onReady(function () { inst.showCaptcha(); })
					.onSuccess(function (res) {
						const token = res && res.token;
						if (token) finish(null, token);
						else finish(new Error('no_token'));
					})
					.onError(function (err) {
						const raw = typeof err === 'string' ? err : String((err && err.message) || err || '');
						const m = raw.match(/\(([a-z_]+)\)\s*$/);
						finish(new Error(m ? m[1] : (raw || 'captchala_error')));
					})
					.onClose(function () { finish(new Error('cancelled')); });
				inst.appendTo(host);
			});
		});
	}

	function messageFor(err) {
		const code = err && err.message;
		if (code === 'cancelled') return '[[captchala:errors.cancelled]]';
		if (code === 'captchala_unavailable' || code === 'issue_failed') return '[[captchala:errors.service_unavailable]]';
		return '[[captchala:errors.generic]]';
	}

	function showError(message) {
		require(['alerts'], function (alerts) {
			alerts.error(message);
		});
	}

	// ----- login / registration forms -----------------------------------

	function bindForm(hostEl) {
		if (hostEl.getAttribute('data-captchala-bound')) return;
		const form = hostEl.closest('form');
		if (!form) return;
		const input = form.querySelector('input[name="' + TOKEN_FIELD + '"]');
		const btn = form.querySelector('#login, #register') || form.querySelector('button[type="submit"], input[type="submit"]');
		if (!input || !btn) return;
		hostEl.setAttribute('data-captchala-bound', '1');

		const action = hostEl.getAttribute('data-action');
		let firstToken = hostEl.getAttribute('data-server-token') || '';
		let busy = false;

		// Capture phase on the form: runs before NodeBB's click handler on the button.
		form.addEventListener('click', function (e) {
			const target = e.target && e.target.closest ? e.target.closest('button, input[type="submit"]') : null;
			if (target !== btn) return;
			if (input.value) return; // token ready: let NodeBB submit
			e.preventDefault();
			e.stopImmediatePropagation();
			if (busy) return;
			busy = true;

			const sct = firstToken;
			firstToken = '';
			const infoP = sct ? Promise.resolve({
				enabled: true,
				appKey: hostEl.getAttribute('data-app-key'),
				serverToken: sct,
				action: action,
				lang: hostEl.getAttribute('data-lang') || '',
			}) : fetchServerToken(action);

			infoP.then(function (info) {
				if (!info.enabled) return '';
				return runChallenge(info);
			}).then(function (token) {
				busy = false;
				if (!token) return;
				input.value = token;
				btn.click();
			}).catch(function (err) {
				busy = false;
				if (err && err.message === 'cancelled') return;
				showError(messageFor(err));
			});
		}, true);
	}

	// A pass token is single-use: once NodeBB has sent the form, the next
	// attempt needs a new challenge.
	if (window.jQuery) {
		window.jQuery(document).ajaxSend(function (ev, xhr, settings) {
			if (!settings || String(settings.type).toUpperCase() !== 'POST') return;
			if (!/\/(login|register)(\?|$)/.test(String(settings.url || ''))) return;
			setTimeout(function () {
				document.querySelectorAll('input[name="' + TOKEN_FIELD + '"]').forEach(function (i) { i.value = ''; });
			}, 0);
		});
	}

	function scan() {
		document.querySelectorAll('[data-captchala-nodebb]').forEach(bindForm);
		if (document.querySelector('[data-captchala-nodebb]')) loadSdk().catch(function () {});
	}

	// ----- composer (new topic / reply) -----------------------------------

	const composerTokens = {};

	require(['hooks'], function (hooks) {
		hooks.on('action:ajaxify.end', scan);

		hooks.on('filter:composer.check', async function (payload) {
			const action = payload && payload.postData && payload.postData.action;
			if (action !== 'topics.post' && action !== 'posts.reply') return payload;
			if (payload.error || composerTokens[payload.post_uuid]) return payload;
			try {
				const info = await fetchServerToken('forum_post');
				if (!info.enabled) return payload;
				composerTokens[payload.post_uuid] = await runChallenge(info);
			} catch (err) {
				payload.error = messageFor(err);
			}
			return payload;
		});

		hooks.on('filter:composer.submit', function (data) {
			const uuid = data && data.composerEl && data.composerEl.attr && data.composerEl.attr('data-uuid');
			if (uuid && composerTokens[uuid] && data.composerData) {
				data.composerData[TOKEN_FIELD] = composerTokens[uuid];
				delete composerTokens[uuid];
			}
			return data;
		});
	});

	if (document.readyState !== 'loading') scan();
	else document.addEventListener('DOMContentLoaded', scan);
}());

'use strict';

define('admin/plugins/captchala', ['settings', 'alerts'], function (Settings, alerts) {
	const ACP = {};

	ACP.init = function () {
		const form = $('.captchala-settings');
		Settings.load('captchala', form);

		$('#save').on('click', function (e) {
			e.preventDefault();
			Settings.save('captchala', form, function () {
				alerts.success('[[captchala:settings.saved]]');
			});
		});
	};

	return ACP;
});

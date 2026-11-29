<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" class="captchala-settings">
				<p class="lead">{{tx("captchala:settings.intro")}}</p>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("captchala:settings.section.credentials")}}</h5>
					<div class="mb-3">
						<label class="form-label" for="app_key">{{tx("captchala:settings.app_key.label")}}</label>
						<input type="text" id="app_key" name="app_key" class="form-control" autocomplete="off" />
						<p class="form-text">{{tx("captchala:settings.app_key.help")}}</p>
					</div>
					<div class="mb-3">
						<label class="form-label" for="app_secret">{{tx("captchala:settings.app_secret.label")}}</label>
						<input type="password" id="app_secret" name="app_secret" class="form-control" autocomplete="new-password" />
						<p class="form-text">{{tx("captchala:settings.app_secret.help")}}</p>
					</div>
					<div class="mb-3">
						<label class="form-label" for="lang">{{tx("captchala:settings.lang.label")}}</label>
						<input type="text" id="lang" name="lang" class="form-control" placeholder="auto" />
						<p class="form-text">{{tx("captchala:settings.lang.help")}}</p>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("captchala:settings.protected_forms.label")}}</h5>
					<div class="form-check form-switch mb-2">
						<input type="checkbox" class="form-check-input" id="protect_login" name="protect_login" checked />
						<label class="form-check-label" for="protect_login">{{tx("captchala:settings.form.login")}}</label>
					</div>
					<div class="form-check form-switch mb-2">
						<input type="checkbox" class="form-check-input" id="protect_register" name="protect_register" checked />
						<label class="form-check-label" for="protect_register">{{tx("captchala:settings.form.register")}}</label>
					</div>
					<div class="form-check form-switch mb-2">
						<input type="checkbox" class="form-check-input" id="protect_post" name="protect_post" checked />
						<label class="form-check-label" for="protect_post">{{tx("captchala:settings.form.post")}}</label>
					</div>
					<div class="form-check form-switch mb-2">
						<input type="checkbox" class="form-check-input" id="skip_admins" name="skip_admins" checked />
						<label class="form-check-label" for="skip_admins">{{tx("captchala:settings.skip_admins.label")}}</label>
						<p class="form-text">{{tx("captchala:settings.skip_admins.help")}}</p>
					</div>
				</div>

				<div class="alert alert-info">
					<strong>{{tx("captchala:settings.help.title")}}</strong>
					<p class="mb-0">{{tx("captchala:settings.help.body")}}</p>
				</div>
			</form>
		</div>

		<!-- IMPORT admin/partials/settings/toc.tpl -->
	</div>
</div>

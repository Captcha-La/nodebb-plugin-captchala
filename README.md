# nodebb-plugin-captchala

CaptchaLa CAPTCHA plugin for [NodeBB](https://nodebb.org). Protects the
login, registration, new topic and reply forms with a CaptchaLa challenge.

- Every widget is rendered with a one-time server token issued on your server.
- Every protected submission is validated on the server; a request without a
  valid pass token is refused, whatever the browser does.
- Admin Control Panel settings page at **ACP → Plugins → CaptchaLa**.
- Optional: administrators post without a challenge.
- i18n: English bundled (`en-GB`); add more locales under `languages/<locale>/`.

## Compatibility

NodeBB **4.x** (`nbbpm.compatibility: ^4.0.0`), Harmony theme or any theme
that renders `loginFormEntry` / `regFormEntry`, and the default composer.

## Install

```sh
# from your NodeBB install root
npm install nodebb-plugin-captchala
./nodebb activate nodebb-plugin-captchala
./nodebb build
./nodebb restart
```

Then open **ACP → Plugins → CaptchaLa**, enter your **App Key** and **App
Secret** from <https://dash.captcha.la>, choose the forms to protect and click
**Save changes**.

## What it protects

| Form                    | Server-side check (NodeBB hook)                 | Action       |
|-------------------------|-------------------------------------------------|--------------|
| Login                   | `filter:login.check`                            | `login`      |
| Registration            | `filter:register.check`                         | `register`   |
| New topic               | `filter:topic.post` / `filter:post-queue.save`  | `forum_post` |
| Reply                   | `filter:topic.reply` / `filter:post-queue.save` | `forum_post` |

Posts that go to the post queue are checked when they are queued; approving
them later does not need a new challenge.

## How the verification works

1. The plugin issues a one-time server token (`sct_…`) on your server with
   your App Key and App Secret.
2. When the visitor submits a protected form, the CaptchaLa widget opens with
   that server token. On success it returns a pass token (`pt_…`), which is
   sent with the form (`captchala_token`).
3. The NodeBB hook validates the pass token on your server. An invalid,
   reused or missing token is refused with a readable error.

The App Secret never reaches the browser.

## Configuration

| Setting            | Description |
|--------------------|-------------|
| `app_key`          | App Key from the CaptchaLa dashboard. Required. |
| `app_secret`       | App Secret. Server-side only. Required. |
| `lang`             | Language tag (e.g. `ja`, `pt-BR`); empty follows the browser. |
| `protect_login`    | Protect the login form (default on). |
| `protect_register` | Protect the registration form (default on). |
| `protect_post`     | Protect new topics and replies (default on). |
| `skip_admins`      | Administrators post without a challenge (default on). |

Until an App Key and App Secret are saved the plugin does nothing.

## Building

`./build.sh` vendors the shared server helpers into `vendor/` and writes
`release/nodebb-plugin-captchala-<version>.tgz` (npm) and `.zip`.

## Branding & support

- CaptchaLa: <https://captcha.la>
- Dashboard: <https://dash.captcha.la>
- Email: <supply@captcha.la>

## License

GPL-3.0-or-later — same family as NodeBB itself.

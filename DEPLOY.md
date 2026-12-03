# Live deploy: moaz.page on Heroku behind Cloudflare

Target: `https://moaz.page` served by the Django app in `server/`, proxied by
Cloudflare, origin TLS validated with Full (Strict).

## 0. Live now: Cloudflare quick tunnel

The named tunnel on this machine (`~/.cloudflared/config.yml`, tunnel
`1bad9ca6-...`) is configured for `d-labz.org` and its credentials file is
missing, so it cannot serve this app; `moaz.page` itself has no DNS record. A
quick tunnel gives a working public URL without account credentials:

```bash
# cloudflared (single binary; the copy used here lives in %TEMP%)
cloudflared tunnel --url http://127.0.0.1:8000 --no-autoupdate

# in another shell, serve the built site in non-debug mode with static files
cd server
DJANGO_DEBUG=0 DJANGO_SECURE_SSL_REDIRECT=0   DJANGO_ALLOWED_HOSTS="127.0.0.1,localhost,.trycloudflare.com"   DJANGO_CSRF_TRUSTED_ORIGINS="https://*.trycloudflare.com"   ../.venv/Scripts/python.exe manage.py runserver 127.0.0.1:8000 --noreload --insecure
```

The `https://<random>.trycloudflare.com` URL changes on every restart and lives
only while both processes run. For the real domain, the Heroku and DNS steps
below still need their two credentials.

Order matters. Heroku's Automated Certificate Management (ACM) issues the origin
certificate only after the custom domain resolves to its `*.herokudns.com`
target, and Cloudflare cannot validate that certificate until it exists. So:
app, then domains, then DNS, then certificate, then Strict.

Two helper scripts enforce that order:

```bash
bash scripts/live_deploy.sh heroku   # app, config, push, custom domains
bash scripts/live_deploy.sh dns      # Cloudflare records, ACM, Full (Strict)
bash scripts/live_deploy.sh verify   # live checks
```

Each step is idempotent and prints what it changed. Everything below can also be
run by hand.

---

## 1. Credentials to create, and where they go

Nothing here is committed. `.env.deploy` is matched by `.env.*` in `.gitignore`.

| What | Where to create it | Permission | Where to put it |
| --- | --- | --- | --- |
| Heroku account with a payment method | https://signup.heroku.com, then Billing | none | not a file; Eco dyno is $7/month, Heroku has no free apps since Nov 2022 |
| Heroku API key | `heroku authorizations:create -d "moaz.page deploy" --short`, or Dashboard → Account settings → API Key | full account scope, treat as a password | `HEROKU_API_KEY` in `.env.deploy` |
| Cloudflare API token | https://dash.cloudflare.com/profile/api-tokens → Create Token → Create Custom Token | Zone → DNS → **Edit**; Zone → Zone Settings → **Edit**; Zone → Zone → **Read** | `CLOUDFLARE_API_TOKEN` in `.env.deploy` |
| Cloudflare Zone ID | Zone overview page, right column, or let the script fetch it with Zone:Read | none | `CF_ZONE_ID` in `.env.deploy` (optional) |

Cloudflare token scoping, exactly:

- Permissions: `Zone` / `DNS` / `Edit`, `Zone` / `Zone Settings` / `Edit`,
  `Zone` / `Zone` / `Read`.
- Zone Resources: Include, Specific zone, `moaz.page`.
- TTL: one day is enough for this work. Reissue if it expires.

Do not use the Global API Key, and do not paste either credential into chat or a
commit. The token can read and rewrite this zone's DNS and TLS mode, which is
everything needed to take the site offline.

Create the file:

```bash
cp .env.deploy.example .env.deploy
# fill in HEROKU_API_KEY and CLOUDFLARE_API_TOKEN, then:
set -a; . ./.env.deploy; set +a
```

Alternatively skip the key file and run `heroku login`, which writes a token to
`~/.netrc` and keeps the CLI authenticated for this machine. The Cloudflare
token is still required.

---

## 2. Create the Heroku app

```bash
heroku create moaz-page --stack heroku-26
heroku git:remote -a moaz-page
```

`project.toml` pins `heroku/builder:26` and `.python-version` pins 3.12, so the
slug is built with Python 3.12 on the `heroku-26` stack. `requirements.txt` is
pinned to Django 5.2.7, gunicorn 23.0.0, whitenoise 6.9.0.

Config vars, with the real `herokuapp.com` hostname included so health checks
work before DNS exists:

```bash
APP_HOST=$(heroku apps:info -a moaz-page --json \
  | ./.venv/Scripts/python.exe -c 'import json,sys;print(json.load(sys.stdin)["app"]["web_url"].split("//")[1].strip("/"))')

heroku config:set -a moaz-page \
  DJANGO_DEBUG=0 \
  DJANGO_SECRET_KEY="$(./.venv/Scripts/python.exe -c 'import secrets;print(secrets.token_urlsafe(64))')" \
  DJANGO_ALLOWED_HOSTS="moaz.page,www.moaz.page,$APP_HOST" \
  DJANGO_CSRF_TRUSTED_ORIGINS="https://moaz.page,https://www.moaz.page" \
  SITE_URL="https://moaz.page"
```

`SECURE_SSL_REDIRECT` defaults to on when `DJANGO_DEBUG=0`, and
`SECURE_PROXY_SSL_HEADER` already trusts Heroku's `X-Forwarded-Proto`, so
requests that reach the app over http are redirected without a loop.

Deploy:

```bash
git push heroku main
heroku ps:scale web=1:eco -a moaz-page    # drop ":eco" on a paid Standard plan
heroku logs --tail -a moaz-page
```

The build runs `collectstatic` in the release phase. The Vite bundle is
committed under `server/portfolio/static/dist/`, so the slug serves the site
without a Node build step.

Confirm the app answers on its own hostname before touching DNS:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' "https://$APP_HOST/"
curl -sS "https://$APP_HOST/api/health/"
```

Expect `200` and a JSON health body.

## 3. Add the custom domains

```bash
heroku domains:add moaz.page -a moaz-page
heroku domains:add www.moaz.page -a moaz-page
heroku domains -a moaz-page
```

The last command prints one `*.herokudns.com` target per hostname. Those targets
are the only values Cloudflare should point at. A CNAME to
`moaz-page-*.herokuapp.com` fails certificate validation, because Heroku issues
the certificate for the custom domain, not for the app hostname.

Do not enable ACM yet. The certificate is requested after the records exist, in
step 4.

## 4. Point Cloudflare at Heroku

The script backs up the zone before writing anything, so this is reversible:

```bash
bash scripts/live_deploy.sh dns
```

What it does, in order:

1. Fetches the zone ID by name and writes the current DNS records, SSL mode and
   Always Use HTTPS setting to `deploy_backup/cloudflare-<timestamp>.json`.
2. Reads both `herokudns.com` targets from `heroku domains --json`.
3. Creates two proxied CNAME records, at the apex (`moaz.page`) and at
   `www.moaz.page`. Cloudflare flattens the apex CNAME, so no A record and no IP
   address is involved. An existing CNAME at either name is updated in place. An
   A or AAAA record at either name stops the script rather than being deleted.
4. Sets SSL mode to **Full** and turns Always Use HTTPS off, so the ACM HTTP
   challenge and the first requests are not redirected or rejected.
5. Enables ACM (`heroku certs:auto:enable`) and polls `heroku certs:auto` until
   the status reads `Cert Issued`, usually 45 to 60 minutes.
6. Sets SSL mode to **Full (Strict)**, then turns Always Use HTTPS back on.

Manual equivalent of steps 3 to 6:

```bash
ZID=<zone id>
TARGET_APEX=<moaz.page target>
TARGET_WWW=<www target>

curl -sS -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/dns_records" \
  -d "{\"type\":\"CNAME\",\"name\":\"moaz.page\",\"content\":\"$TARGET_APEX\",\"proxied\":true,\"ttl\":1}"

curl -sS -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/dns_records" \
  -d "{\"type\":\"CNAME\",\"name\":\"www.moaz.page\",\"content\":\"$TARGET_WWW\",\"proxied\":true,\"ttl\":1}"

curl -sS -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/settings/ssl" -d '{"value":"full"}'

curl -sS -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/settings/always_use_https" -d '{"value":"off"}'

heroku certs:auto:enable -a moaz-page
heroku certs:auto -a moaz-page        # repeat until "Cert Issued"

curl -sS -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/settings/ssl" -d '{"value":"strict"}'

curl -sS -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/zones/$ZID/settings/always_use_https" -d '{"value":"on"}'
```

Full (Strict) validates the origin certificate against a public CA, and Heroku's
ACM certificate is issued by Let's Encrypt for `moaz.page` and `www.moaz.page`.
That is what makes Strict possible here, with no Origin CA certificate.

### If ACM stays failing, or Strict returns 525 / 526

`525` means Cloudflare could not complete a TLS handshake with the origin, which
in practice means the ACM certificate is not on the dynos yet or DNS is not on
the `herokudns.com` target. Check, in this order:

```bash
heroku domains -a moaz-page     # target matches the Cloudflare record?
heroku certs:auto -a moaz-page  # status is Cert Issued?
curl -sS -o /dev/null -w '%{http_code}\n' "https://$APP_HOST/"   # dyno healthy?
```

If ACM will not issue after 24 hours, the deterministic fallback is a Cloudflare
Origin CA certificate uploaded to Heroku. Full (Strict) trusts Origin CA
directly, so no public CA is involved:

```bash
openssl req -new -newkey rsa:2048 -nodes -keyout origin.key -out origin.csr \
  -subj "/CN=moaz.page"
```

Create the certificate in Cloudflare under SSL/TLS, Origin Server, with
hostnames `moaz.page` and `www.moaz.page`, then:

```bash
heroku certs:auto:disable -a moaz-page
heroku certs:add origin.crt origin.key -a moaz-page
```

Keep `origin.key` and `origin.crt` out of git; `*.key` and `*.crt` are ignored.
Heroku requires an RSA key for custom certificates until its ECDSA rollout
completes on 21 December 2026.

## 5. Verify

```bash
bash scripts/live_deploy.sh verify
```

Equivalent by hand:

```bash
curl -sSI https://moaz.page/ | head -20
curl -sS https://moaz.page/api/health/
curl -sSI https://www.moaz.page/ | head -5
curl -sS https://moaz.page/sitemap.xml | head -5
```

Expect: `200` on both hostnames, `strict-transport-security` present,
`content-security-policy` present, `/api/health/` returning JSON, and the
sitemap listing `https://moaz.page/` URLs. Then reload the three routes in a
browser and confirm the console is clean, since the committed bundle is what
Heroku serves.

## 6. Rollback

The backup written in step 4 restores the previous state: delete the two CNAME
records and recreate whatever the backup held at those names, then set SSL mode
and Always Use HTTPS back to the recorded values. If the zone had no records at
the apex or `www`, deleting the CNAMEs returns it to exactly that.

To take the site offline without losing the deployment, unpublish by removing
the custom domains (`heroku domains:remove`) and deleting the CNAMEs. To stop
dynos, `heroku ps:scale web=0`.

## 7. What cannot be done from this machine

The Heroku CLI is installed, but the account login, the payment method, the
Cloudflare token and the zone changes are yours: the first two need your
credentials, and the last two need a token only you can mint. Nothing in this
repository needs to change for the deploy to work.

# Production deployment

How the production server for `researchcenter.jkkniu.edu.bd` is set up. Secrets, server addresses and passwords are **not** stored in this repository.

## Architecture

```
Internet ──► Caddy (host, :80/:443, automatic HTTPS)
               ├── /v1/*        ──► 127.0.0.1:5000 ──► rec_backend (Node, :4000)
               ├── /uploads/... ──► files on disk (only pdf/doc/docx/jpg/jpeg/jfif/png)
               └── everything else ──► 127.0.0.1:5001 ──► frontend (nginx)
rec_backend ──► rec_mongo (MongoDB 8.0, internal Docker network only)
```

Docker publishes ports on `127.0.0.1` only. Docker's firewall rules bypass UFW, so binding to all interfaces would expose the containers directly.

## Directory layout on the server

```
/var/www/rec_website/            chmod 711
├── rec/                         this repository (chmod 750)
│   ├── Backend/.env             chmod 600
│   └── Frontend/.env            chmod 600
├── uploads/                     proposal, document, marksheet, evaluation_sheet,
│                                invoice, notices, profile (dirs 755, files 644)
└── backup/                      chmod 750
    ├── mongo/                   daily database archives
    ├── uploads/                 weekly uploads tarballs
    └── scripts/backup.sh, backup.log
```

`docker-compose.yml` mounts `../uploads/*` into the backend, so the repository must live in `/var/www/rec_website/rec`.

## 1. Server prerequisites

- Ubuntu with Docker + docker compose v2, UFW allowing only 22/80/443, fail2ban.
- SSH: key-only login. Example `/etc/ssh/sshd_config.d/00-hardening.conf`:
  ```
  PasswordAuthentication no
  KbdInteractiveAuthentication no
  PermitRootLogin no
  MaxAuthTries 3
  X11Forwarding no
  ```
  The file name must sort before `50-cloud-init.conf`, because sshd uses the first value it reads. Test with `sudo sshd -t` before `sudo systemctl reload ssh`, and keep your current session open until a new login works.
- Caddy from the official repository (https://caddyserver.com/docs/install#debian-ubuntu-raspbian).

## 2. Environment files

`Backend/.env` (see `Backend/.env.example`):

| Variable | Value |
|---|---|
| `PORT` | `4000` |
| `NODE_ENV` | `production` |
| `DB_URI` | `mongodb://rec_mongo:27017/RECDB` |
| `SECRET_KEY_STUDENT`, `SECRET_KEY_TEACHER`, `SECRET_KEY_REVIEWER`, `SECRET_KEY_ADMIN`, `SECRET_KEY_UPDATE_REQUEST` | **each a different** `openssl rand -hex 48` |
| `EMAIL_USERNAME` / `EMAIL_PASSWORD` | Gmail address and a Gmail **App Password** |
| `FRONTEND_URL`, `FRONTEND_BASE_URL`, `BACKEND_URL` | `https://researchcenter.jkkniu.edu.bd` |
| `CORS_ORIGINS` | `https://researchcenter.jkkniu.edu.bd` |
| `TRUST_PROXY_HOPS` | `1` (one reverse proxy: Caddy) |
| `LOGIN_OTP_ENABLED` | `true` to require an emailed code at login (see section 6); needs working email |

Generate the secrets on the server and never reuse one key for two purposes:
```bash
cd /var/www/rec_website/rec
umask 077
for k in STUDENT TEACHER REVIEWER ADMIN UPDATE_REQUEST; do echo "SECRET_KEY_$k=$(openssl rand -hex 48)"; done
```
Changing `SECRET_KEY_ADMIN` logs everyone out. Changing `SECRET_KEY_REVIEWER` / `SECRET_KEY_UPDATE_REQUEST` invalidates review and update links that were already emailed.

`Frontend/.env`:
```
VITE_API_URL=https://researchcenter.jkkniu.edu.bd/v1
VITE_MAX_FILE_SIZE=5242880
VITE_JWT_TOKEN_KEY=adminToken
VITE_REVIEWER_HONORIUM=600
```

## 3. Start the stack

```bash
cd /var/www/rec_website/rec
mkdir -p ../uploads/{proposal,document,marksheet,evaluation_sheet,invoice,notices,profile}
docker compose up -d --build
docker compose ps
```

**MongoDB on newer kernels:** MongoDB 8 refuses to start on kernels it sees as 6.19+ (SERVER-121912). Ubuntu's `7.0.0-xx` kernels already contain the upstream 7.0.14 fix (`cat /proc/version_signature`), so `docker-compose.yml` sets `GLIBC_TUNABLES=glibc.pthread.rseq=1` for `rec_mongo` to skip the false check.

## 4. Caddy

```bash
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo mkdir -p /var/log/caddy && sudo chown -R caddy:caddy /var/log/caddy
sudo caddy validate --config /etc/caddy/Caddyfile
sudo chown -R caddy:caddy /var/log/caddy   # validate runs as root and may create the log file as root
sudo systemctl reload caddy
```
Caddy obtains and renews the Let's Encrypt certificate automatically.

The `/uploads` rule only serves known document/image extensions from known folders. Anything else (e.g. `.php`, `.html`, `.svg`) returns 404, even if such a file exists on disk.

## 5. Restoring a database backup

```bash
cd /var/www/rec_website/rec
docker compose exec -T rec_mongo mongorestore --gzip --archive --nsInclude 'RECDB.*' < /path/to/backup.archive.gz
```
Add `--drop` to replace existing collections. Uploaded files are restored by copying them back into `/var/www/rec_website/uploads/`.

## 6. Admin accounts

The old link-based password-reset endpoints were removed (they were insecure); admins and notice managers now reset their own password with an email code (see "Forgot password" below). An administrator can also set a password directly from the server:
```bash
docker compose exec -it rec_backend node scripts/set-admin-password.js admin <email>
docker compose exec -it rec_backend node scripts/set-admin-password.js noticer <email>
```
The script asks for the password twice (hidden, at least 12 characters), hashes it with bcrypt, clears any pending reset token and signs out every session that was opened with the old password.

### Two-step login (email code)

With `LOGIN_OTP_ENABLED=true` in `Backend/.env`, admin and notice-manager logins need two steps:
1. Correct email + password: no token yet. A 6-digit code is emailed to the account's address.
2. The code is entered on the login page and the token is issued.

Rules:
- A code is valid for **5 minutes**, works **once**, and only the newest code for an account is valid.
- After **5 wrong codes** the attempt is cancelled and the user starts again from the password.
- A new code can be requested after **60 seconds** ("Resend code").
- Only hashes of the code are stored, in the `loginotps` collection; MongoDB deletes expired entries automatically.
- The email shows the time and IP address of the attempt, so a user who did not try to log in knows their password is compromised.

**Enable it only after email works.** If the email cannot be sent, login stops at step 1 with "Could not send the login code email", and nobody can log in. Test the Gmail settings first:
```bash
docker compose exec -T rec_backend node -e "require('nodemailer').createTransport({service:'gmail',auth:{user:process.env.EMAIL_USERNAME,pass:process.env.EMAIL_PASSWORD}}).verify().then(()=>console.log('Gmail OK')).catch(e=>console.log('FAILED',e.message))"
```
Then set `LOGIN_OTP_ENABLED=true` and run `docker compose up -d rec_backend`. To switch it off in an emergency, set it to `false` and restart the backend the same way.

### Forgot password (email code)

The login pages have a **Forgot password?** link (`/admin/forgot-password` and `/notice-manager/forgot-password`).
1. The user enters their email. The page always answers "If this email belongs to an account, a reset code has been sent", whether or not the account exists, so the form cannot be used to discover admin emails.
2. If the account exists, a 6-digit code is emailed. The user enters the code with a new password (twice).

Rules:
- A code is valid for **10 minutes**, works **once**; asking again within **60 seconds** keeps the code already sent.
- After **5 wrong codes** the code is destroyed and a new one must be requested.
- New password: at least **10 characters**, with letters and numbers, and different from the current one.
- After a reset, every logged-in session of that account is signed out and a "Your password was changed" email is sent (with time and IP).
- Rate limits per IP: 5 code requests and 10 wrong codes per 15 minutes.
- Codes are stored only as hashes in the same `loginotps` collection (`purpose: "reset"`); a reset code can never be used as a login code or for another account type.

This works only when email works; it does not depend on `LOGIN_OTP_ENABLED`. Whoever controls the account's mailbox can reset the password, so the mailbox itself must be protected (strong password and 2-step verification on Gmail).

## 7. Backups

```bash
cp deploy/backup.sh /var/www/rec_website/backup/scripts/backup.sh
chmod 700 /var/www/rec_website/backup/scripts/backup.sh
( crontab -l 2>/dev/null; echo "30 2 * * * /var/www/rec_website/backup/scripts/backup.sh" ) | crontab -
```
- Database: daily, verified with `mongorestore --dryRun`, kept 14 days.
- Uploads: weekly (Sunday), kept 4 weeks.
- Check `backup/scripts/backup.log` for `ERROR` lines.
- Copy backups **off the server** regularly; a backup on the same machine is lost with it.

## 8. Deploying updates

```bash
cd /var/www/rec_website/rec
git pull
docker compose up -d --build
docker compose logs --tail 50 rec_backend
```

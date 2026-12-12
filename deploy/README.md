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

The password-reset endpoints were removed. Set or change admin passwords from the server:
```bash
docker compose exec -it rec_backend node scripts/set-admin-password.js admin <email>
docker compose exec -it rec_backend node scripts/set-admin-password.js noticer <email>
```
The script asks for the password twice (hidden, at least 12 characters), hashes it with bcrypt and clears any pending reset token.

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

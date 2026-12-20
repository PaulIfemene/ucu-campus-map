# Deploying UCU 3D Campus Map (`map.ucu.ac.ug`) to GitHub + Netlify

Everything in this project—all 91 modeled buildings, your mapped locations, uploaded cover & 360° photos, custom roads/walk paths, cars, avatars, named trash bins, named gates, trees, lively grass, multi-page PDF export, and secure Admin authentication—stays **100% intact** on GitHub + Netlify.

---

## 1. Set Your Secure Admin Credentials

Run this once in your terminal to generate a cryptographically salted `scrypt` password hash and session signing secret:

```bash
npm run hash-password -- "ChooseYourStrongPassword123!"
```

Copy the 3 lines it outputs (`ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `AUTH_SESSION_SECRET`):
- Paste them into your local `.env` (for local editing on `localhost:5173` — `.env` is strictly gitignored).
- Save them for Step 3 below (Netlify Environment Variables).

---

## 2. Sync Your Local SQLite Map Data & Push to GitHub

Whenever you make edits locally on your laptop, run:

```bash
npm run sync:static
```

This exports your live `server-data/ucu-map.sqlite` (all buildings, tags, roads, walk paths, props, settings) into `public/data/` and copies all images from `server-data/uploads/` into `public/uploads/`. *(This also runs automatically before `npm run build`.)*

Then push to GitHub:

```bash
git init
git add .
git commit -m "Deploy UCU Interactive 3D Campus Map"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/ucu-campus-map.git
git push -u origin main
```

---

## 3. Deploy on Netlify (2-Minute Setup)

1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import an existing project** → connect your GitHub repo.
2. Netlify reads `netlify.toml` automatically:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
3. Before or right after deploying, go to **Site configuration → Environment variables** and add:
   - `ADMIN_USERNAME` (e.g. `your-admin-username`)
   - `ADMIN_PASSWORD_HASH` (the `scrypt$...` string from `npm run hash-password`)
   - `AUTH_SESSION_SECRET` (the 64-char hex secret from `npm run hash-password`)
4. **(Optional — 2-Way GitHub Sync from Live Site):** To also push live Netlify Admin edits & uploaded images straight back to GitHub with one click inside **Admin → Settings**, add:
   - `GITHUB_TOKEN` (GitHub fine-grained Personal Access Token with **Contents: Read & Write** for this repo)
   - `GITHUB_REPO` (`YOUR_USERNAME/ucu-campus-map`)
   - `GITHUB_BRANCH` (`main`)
5. Trigger a redeploy (**Deploys → Trigger deploy**).

---

## How Live Edits & GitHub Pushes Work Together

- **Public Guests:** Anyone visiting your Netlify link browses as a read-only **Guest** with zero admin controls. Every write/upload API route is protected server-side by an `HttpOnly`, `Secure`, HMAC-SHA256 signed session cookie.
- **Editing Live on Netlify:** Click **Admin Login** (or **Students/Staff Login** on the Hero page), sign in with your username & password, and edit roads, paths, cars, avatars, trash bins, gates, trees, buildings, tags, and upload images. Changes save immediately to **Netlify Blobs** so every Guest visitor on the internet sees them right away.
- **Pushing Local Changes to GitHub:** Whenever you edit locally, run `npm run sync:static` and `git push`, Netlify rebuilds and compares `public/data/manifest.json`'s timestamp against Netlify Blobs—automatically serving your freshly pushed GitHub update!

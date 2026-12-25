# Deploying ShopSphere on Render

## Option 1: Deploy via GitHub + Render Web Service
1. Push this project repository to GitHub (or GitLab).
2. Sign in to [Render](https://render.com) and click **New → Web Service**.
3. Connect your repository and configure:
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Add environment variable:
   - `NODE_ENV` = `production`
5. Click **Create Web Service**. Render automatically assigns `PORT`.

## Option 2: Blueprint (`render.yaml`)
1. Push this project (including `render.yaml`) to GitHub.
2. On Render, click **New → Blueprint** and pick your repository.
3. Render reads `render.yaml` and sets up the service automatically.

## Persistent Storage Note
On Render's free plan, the local filesystem resets when the service restarts or redeploys, which restores the initial sample dataset. To keep all edits, uploaded images, and admin accounts permanently across deploys, upgrade to a paid Render plan, attach a **Persistent Disk** mounted at `/var/data`, and set the environment variable:
- `DATA_DIR` = `/var/data`

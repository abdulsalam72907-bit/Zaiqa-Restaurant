# ZAIQA — Vercel deployment edition

React + Vite frontend, Express + Node.js API, MongoDB Atlas database. Includes 36 menu items with locally stored food images, registration/login, cart notifications, cash-on-delivery demo checkout, order history, and MongoDB-backed feedback.

## Important deployment layout

Deploy this one GitHub repository as **two Vercel projects** (both on Vercel):

- Frontend project Root Directory: `client` (Vite).
- Backend project Root Directory: `server` (Express).
- Database: MongoDB Atlas (local MongoDB is only for local development).

The Express app exports a default app from `server/index.js` for Vercel Functions. `server/local.js` is used only for local development.

## 1. Create MongoDB Atlas database

Create a free Atlas deployment, a database user with read/write access to the `zaiqa` database, and configure Network Access. For a basic Vercel deployment, Atlas may require `0.0.0.0/0` because serverless outbound IPs can vary; use a strong unique password and least-privilege database user. Copy the Atlas connection string and replace the password placeholder. Do not commit it.

## 2. Push this project to GitHub

From the project root in PowerShell (replace the remote URL with your own repository URL):

```powershell
git init
git add .
git commit -m "Prepare ZAIQA for Vercel"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/zaiqa-restaurant.git
git push -u origin main
```

The root `.gitignore` excludes `.env`, `node_modules`, and build output. Never commit secrets.

## 3. Deploy the backend on Vercel

1. In Vercel, Add New → Project, import the GitHub repository.
2. Set Root Directory to `server`.
3. Framework should detect Express; if prompted, select Express or Other with no build command. The entry point is `index.js` and exports the Express app.
4. Add these Production Environment Variables:
   - `MONGO_URI` = your MongoDB Atlas connection string
   - `JWT_SECRET` = a unique random secret of at least 32 characters (do not use the example value)
   - `CLIENT_ORIGIN` = the frontend's final Vercel URL, e.g. `https://zaiqa-restaurant.vercel.app` (no trailing slash). You can add comma-separated origins if needed.
5. Deploy and copy the backend deployment URL, e.g. `https://zaiqa-api.vercel.app`.

Test `https://YOUR-BACKEND.vercel.app/` and expect `{ "message": "Zaiqa API ready" }`. Test `/api/menu` and expect the menu JSON.

## 4. Deploy the frontend on Vercel

1. Add New → Project and import the same GitHub repository again.
2. Set Root Directory to `client`.
3. Framework Preset: Vite. Build Command: `npm run build`. Output Directory: `dist`. Install Command: `npm install`.
4. Add Production Environment Variable:
   - `VITE_API_URL` = backend URL from step 3, e.g. `https://zaiqa-api.vercel.app` (no trailing slash and no `/api`).
5. Deploy. Copy the frontend URL.

## 5. Final connection and redeploy

Go back to the backend Vercel project → Settings → Environment Variables. Set `CLIENT_ORIGIN` to the exact frontend production URL, with no trailing slash. Redeploy the backend after changing it. If you change `VITE_API_URL`, redeploy the frontend too because Vite embeds it at build time.

## Local development

Use the existing local MongoDB service. In PowerShell terminal 1:

```powershell
cd server
npm install
Copy-Item .env.example .env
$secret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
(Get-Content .env) -replace '^JWT_SECRET=.*$', "JWT_SECRET=$secret" | Set-Content .env
npm run dev
```

Keep it running. In terminal 2 from the project root:

```powershell
cd client
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. Local Vite proxy sends `/api` to `http://localhost:5000`; production uses `VITE_API_URL`.

## Troubleshooting

- `MONGO_URI is missing`: add it to the backend Vercel project's environment variables and redeploy.
- MongoDB connection timeout: verify Atlas Network Access, database username/password, and encoded special characters in the connection string.
- Browser CORS error: set backend `CLIENT_ORIGIN` to the exact frontend URL and redeploy backend.
- Frontend cannot load menu: verify `VITE_API_URL` points to backend origin (no `/api` suffix), then redeploy frontend.
- `JWT_SECRET` error: set a private random secret of at least 32 characters in backend Vercel environment variables.

## Project notes

The checkout is a cash-on-delivery educational demo; it does not process real payments or deliveries. There is no admin dashboard or rate limiting. Login state is held in memory and resets on refresh. Test registration, login, cart, orders, feedback, and image loading after deployment.

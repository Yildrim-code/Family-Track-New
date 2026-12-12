# FamilyTrack — Setup & Free Deployment Guide

FamilyTrack lets the **location owner** sign in with Google, share live GPS using cryptographically random private links (`publicShares/{token}`), and let anyone with the link view the live location on OpenStreetMap **without signing in or creating an account**.

## 1. How It Works
- **Owner (authenticated with Google):** Opens **Share Links**, clicks **Create Sharing Link** (with optional expiry), copies/shares the generated URL (`https://your-domain/?share=RANDOM_TOKEN`), refreshes GPS on demand or every ~5 minutes while the page stays open, and can disable or delete any link at any time.
- **Visitor (no login required):** Opens the `?share=TOKEN` link and sees only a clean Leaflet + OpenStreetMap map with the owner's display name, live location marker, accuracy circle, last updated time, and a warning when the update is older than 10 minutes. Disabled or expired links immediately show an unavailable message.
- **Privacy & Existing Data:** All existing Firebase users, families, locations, history, and SOS collections remain untouched and protected. Public viewers can only read the single active `publicShares/{token}` document they have the exact token for — they cannot list all shares, write anything, or read any private user or family data.

## 2. Firestore Security Rules
The updated rules are in `firestore.rules` and include the hardened `/publicShares/{token}` block. If deploying on your own Firebase project, paste `firestore.rules` into **Firebase Console → Firestore Database → Rules** and click **Publish**.

## 3. Free Deployment on Cloudflare Pages
1. Push this project folder to a free GitHub repository.
2. In Cloudflare Pages, connect the repository with:
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
3. Add your `VITE_FIREBASE_*` environment variables if overriding `firebase-applet-config.json`.
4. Add your Cloudflare Pages HTTPS domain (e.g. `familytrack-bd.pages.dev`) under **Firebase Console → Authentication → Settings → Authorized domains**.
5. `public/_redirects` automatically handles SPA routing (`/* /index.html 200`).

## 4. Honest Browser & Free-Tier Limitations
- Standard web browsers suspend GPS updates when closed or locked. Location updates run roughly every 5 minutes while the owner's FamilyTrack page stays open.
- Anyone who receives a sharing link can view the owner's live location while the link is enabled and unexpired — do not post links publicly.
- Strictly free tier: uses Leaflet, React-Leaflet, OpenStreetMap tiles (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`), Firebase Auth, and Cloud Firestore Spark plan. No Google Maps API, Mapbox, or Cloud Functions.

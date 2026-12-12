# FamilyTrack — Setup & Free Deployment Guide

FamilyTrack is a real, privacy-first family location-sharing Progressive Web App (PWA) built with React, TypeScript, Vite, Firebase (Authentication + Cloud Firestore), Leaflet, and OpenStreetMap.

## 1. What Works Right Out of the Box
- Real Google Sign-In with persistent sessions (no fake users).
- Private family group creation with atomic admin membership.
- Dual invitation system: **expiring shareable links** and **email-targeted invitations**.
- Strict Firestore Security Rules (`firestore.rules`) blocking cross-family access and unauthorized reads/writes.
- Real HTML5 Geolocation sharing with explicit consent, start/pause/resume/stop, 5-minute foreground refresh, and >10-minute outdated indicators.
- Interactive Leaflet + OpenStreetMap map with **Light & Dark map toggle**, accuracy circles, member detail cards, "Center on me", and "Fit all family".
- 24-hour location history map & timestamps with best-effort client cleanup.
- Emergency SOS alerts with confirmation, optional note, live banner for online members, map jump, and `tel:` call shortcut.
- Real-time in-app notifications feed.
- Full English and Bengali (`বাংলা`) interface with a switcher in Settings.
- Installable PWA manifest, service worker, PNG icons (192, 512, maskable 512, Apple 180), and offline banner.

## 2. Firebase Configuration (Free Spark Plan)
Inside AI Studio, Firebase Authentication (Google) and Cloud Firestore have already been provisioned and `firestore.rules` has been deployed.

If you later deploy on your own Firebase project:
1. Open [Firebase Console](https://console.firebase.google.com/) and create a free **Spark** project (no billing account required).
2. Enable **Authentication → Sign-in method → Google**.
3. Create a **Cloud Firestore** database.
4. Go to **Firestore Database → Rules**, paste the contents of `firestore.rules`, and click **Publish**.
5. Under **Authentication → Settings → Authorized domains**, add your Cloudflare Pages domain (e.g. `familytrack.pages.dev`).
6. Copy your Firebase web config values into `firebase-applet-config.json` **or** set these environment variables on Cloudflare Pages:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_DATABASE_ID` (leave blank if using `(default)`)

## 3. Free Deployment on Cloudflare Pages
1. Push this project folder to a free GitHub repository.
2. Sign in to [Cloudflare Pages](https://pages.cloudflare.com/) and click **Create a project → Connect to Git**.
3. Select your repository and use:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Add your `VITE_FIREBASE_*` environment variables if overriding the bundled config.
5. Click **Save and Deploy**. `public/_redirects` automatically handles SPA routing (`/* /index.html 200`).
6. Add the generated `*.pages.dev` HTTPS URL to Firebase Authentication → Authorized domains.

## 4. Honest Browser & Free-Tier Limitations
- **Background GPS**: Mobile browsers pause websites when locked or closed. Location refreshes roughly every 5 minutes while FamilyTrack stays open and sharing is active.
- **Push Notifications**: Alerts appear in real time inside the app while open. Closed-app push notifications require an external push notification backend.
- **Automatic Emails**: On the ৳0 free tier without Cloud Functions, email invites do not send emails automatically — copy/share the generated link, and the invitee will also see the pending invitation automatically once they sign in with that exact Google email.
- **24-Hour History Cleanup**: Without scheduled server jobs, expired history entries (>24h) are cleaned up best-effort from active clients.
- **Emergency Note**: For immediate life-threatening emergencies, always call your local emergency number (e.g., `999` in Bangladesh).

## 5. Testing on Real Phones
After deploying to an HTTPS URL:
- Open on Android Chrome and iPhone Safari to test real GPS accuracy and permission prompts.
- Use **Settings → Install App** (Android/desktop) or **Share → Add to Home Screen** (iPhone Safari) to verify PWA installation.
- Test joining with a second real Google account using an expiring link or email invite.

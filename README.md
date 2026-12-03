# RemotePlay Web Client

Hosted on GitHub Pages.

## Enable GitHub Pages

1. Go to the repository Settings → Pages
2. Source: Deploy from a branch
3. Branch: `main` / `/ (root)`
4. Save

The site will be available at: **https://qixeley.github.io/remote-play/**

## Signaling Server

GitHub Pages is static only. You still need a signaling server for pairing.

Options:
- Run the Node.js server locally (`cd server && npm start`) and set `SIGNALING_URL` in `app.js` to `ws://YOUR_LOCAL_IP:8080`
- Deploy the server to Glitch, Render, Railway, or any free Node host and update the URL to `wss://your-server`

The Android app and server source are in the original project archive.

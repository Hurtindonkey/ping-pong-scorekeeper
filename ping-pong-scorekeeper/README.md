# Ping Pong Scorekeeper

A simple one-game scorekeeper for iPhone or any modern browser. First to 21 wins, provided they lead by at least two points. Use the buttons to add points, undo the last point, or start a new game.

## Voice scoring

Tap **Start listening**, grant any requested microphone or speech-recognition permissions, and say “point player one” or “point player two.” Listening is intended to continue while the app is visible, but browser support varies and some browsers interrupt or do not offer speech recognition. If interrupted, tap **Start listening** again; manual scoring remains available. Listening stops when the app is hidden or the game ends. Voice recognition may require an internet connection.

This app does not save audio recordings. The browser's speech-recognition provider may process audio remotely; check your browser's privacy information.

## Install on iPhone

After deployment, open the HTTPS app address in Safari. Tap **Share**, then **Add to Home Screen**. If the option is not visible, scroll through the share sheet. Launch it from the Home Screen and allow microphone and speech permissions when prompted. Voice support can differ between Safari and the installed app; use the buttons if it is unavailable.

## Run and test

Serve this directory over HTTP on your computer, for example `python3 -m http.server 8000`, then open `http://localhost:8000/`. On a phone, speech and microphone features generally require an HTTPS address. Run the tests with `npm test` (Node.js required; no dependencies to install).

## Deploy with GitHub Pages

Create a public GitHub repository, upload these files to the default branch, then in **Settings → Pages**, choose **Deploy from a branch**, select the default branch and `/ (root)`, and save. Open the HTTPS address shown in Pages after deployment completes. GitHub Pages availability depends on repository and account settings.

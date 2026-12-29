# Ping Pong Scorekeeper

A simple one-game scorekeeper for iPhone or any modern browser. First to 21 wins, provided they lead by at least two points. Use the buttons to add points, undo the last point, or start a new game.

Enter names in the player fields. Completed games are automatically saved with the names, score, and date in the current browser's local storage. Undoing the winning point removes that result until the game is won again. Names and history stay on this device and in this browser; they do not sync and may be deleted when website data is cleared. If storage is unavailable, the app displays a warning and scoring still works.

## Voice scoring

Tap **Start listening**, grant any requested microphone or speech-recognition permissions, and say “score player one,” “score player two,” or “score” followed by a player's name, such as “score Alex.” The app can recognize these phrases within surrounding conversation. It ignores a recognition result containing multiple score commands rather than guessing; say each command separately. The original exact “point player one,” “point player two,” and “point Alex” commands still work. The recognized name must match the entered name; similar, identical, or overlapping names can be ambiguous, so use the numbered commands if needed. Background speech can still cause missed or accidental points, so check the score and use Undo if needed. Listening is intended to continue while the app is visible, but browser support varies and some browsers interrupt or do not offer speech recognition. If interrupted, tap **Start listening** again; manual scoring remains available. Listening stops when the app is hidden or the game ends. Voice recognition may require an internet connection.

When supported by the browser, a voice point may appear before recognition is final. It is marked as pending and can change or disappear; a win is saved only after confirmation. Undoing a pending voice point cancels it and stops listening. Interim results and their speed vary by browser.

This app does not save audio recordings. The browser's speech-recognition provider may process audio remotely; check your browser's privacy information.

## Install on iPhone

After deployment, open the HTTPS app address in Safari. Tap **Share**, then **Add to Home Screen**. If the option is not visible, scroll through the share sheet. Launch it from the Home Screen and allow microphone and speech permissions when prompted. Voice support can differ between Safari and the installed app; use the buttons if it is unavailable.

## Run and test

Serve this directory over HTTP on your computer, for example `python3 -m http.server 8000`, then open `http://localhost:8000/`. On a phone, speech and microphone features generally require an HTTPS address. Run the tests with `npm test` (Node.js required; no dependencies to install).

## Deploy with GitHub Pages

In **Settings → Pages**, choose **Deploy from a branch**, select the default branch and `/ (root)`, and save. The repository's root page redirects to the app in `ping-pong-scorekeeper/`. Open the HTTPS address shown in Pages after deployment completes. GitHub Pages availability depends on repository and account settings.

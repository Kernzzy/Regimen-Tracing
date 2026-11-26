# Iron Log

Your gym and habit tracker. It runs on GitHub Pages and saves every entry into this repo as `data/log.json`.

## Set up (about 5 minutes)

1. **Upload** `index.html`, `style.css`, `app.js`, `regimen.js` and this README to the repo root (this repo already has them if you are reading this on GitHub).
2. **Turn on Pages**: repo Settings, Pages, Deploy from a branch, `main` / `(root)`. The app will be at `https://<your-username>.github.io/<repo-name>/`.
3. **Make a token**: GitHub, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.
   - Repository access: *Only select repositories*, then pick this repo.
   - Permissions: *Contents* set to *Read and write*.
4. **Connect**: open the app, tap *Connect*, paste the token, tap *Save and test*. Owner and repo are filled in for you.

The first autosave creates `data/log.json`. After that, every change is committed within about a second.
Free GitHub Pages needs a public repo, so your log is publicly readable. Keep the repo private only if you have a paid plan with Pages on private repos.

## What it does

- **Home**: a GitHub-style daily grid for each habit, for your workouts, and one combined grid of all habits. Darker squares mean more of the goal done. Tap any square to see that day and jump to edit it. A ring shows today's goals, plus quick buttons to log a workout or habits.
- **Today**: asks which workout you are doing: Push A, Pull A, Shoulders, Push B, Pull B, Legs, Custom, or Rest. Any day, any order. It highlights the one you have not trained for longest.
- **Flexible by design**: tap only the exercises you did. *Add an exercise* lets you pull in an exercise from any other day or type your own, which is remembered for next time. *Custom* is an empty day where you add everything yourself. The week strip lets you jump to a previous day to fill it in.
- **Habits**: daily protein, water, sleep, body weight and anything you add (ticks or numbers, with optional goals). Tap *Add or edit habits*.
- **Progress**: insights (consistency, personal bests, stalled lifts, habits that need attention), a chart for any exercise (top set, estimated 1RM or volume), a 16-week training heatmap, gym days per week, workout mix and habit trends.
- **History**: every session, filterable by exercise, with edit and delete.

## Install it like an app

Open the Pages link on your phone, then Share → Add to Home Screen (iPhone) or the browser menu → Install app (Android). It opens full screen and keeps working offline; entries sync to GitHub when you are back online.

## Good to know

- The token is stored only in the browser where you pasted it. Repeat step 4 on each device.
- Offline entries are kept on the device and pushed when you reconnect.
- Each save is a commit, so GitHub keeps your full history.
- To change the starting exercises, sets, rep targets or habits, edit `regimen.js`.
- Settings has a theme switch and a *Download backup* button.

# Chronicle Aperture

A 2D timing and spatial-puzzle browser game set on an illuminated manuscript page. Built with **HTML5 Canvas** and **plain JavaScript** — no libraries or ES modules.

## Objective
Silhouettes (**dragon, knight, owl, ship, crown**) ride parchment conveyor belts with fading golden light. Slide the brass wax-seal **iris aperture** over a silhouette, match its size, and snap the shutter before its light fades away.

- **Capture**: Centers within `24px` and iris radius within `8px` of the silhouette radius (`100` pts, `-5` ink).
- **Sharp Capture**: Centers within `12px` and iris radius within `4px` of the silhouette radius (`200` pts, `-5` ink).
- **Miss**: Blurry smear, `+8` ink, silhouettes stay on the belt.
- **Lost Silhouette** (light fades out): `+15` ink, respawns after `1s`.
- **Ink Smudge** (Level 2): Snapping while touching a **dark** ink blot cancels the capture and adds `+10` ink.
- **Third Snap Reverse**: Every 3rd snap (hit or miss) reverses the belts directly above and below the used belt with a creak effect.
- **Ink Meter (`0–100`)**: Game is lost if ink reaches `100`.

## Levels
- **Folio I — The Marginalia Folio**: Calm, untimed tutorial with 2 belts (`y: 200, 380` at `60 px/s`). Requires `8` captures. Light fades over `12s` (paused until the first capture).
- **Folio II — The Inkwell Scriptorium**: 3 belts (`y: 150, 290, 430` at `80, 100, 120 px/s`), moving ink blots on each belt (`3s` dark / `1s` fading / `2s` gone), `15` captures in `80s`, light fades over `11s`. Unlocks after winning Folio I.

## Stars
- ★ Win the folio
- ★★ Win with ink at `50` or less
- ★★★ Win with ink at `20` or less

Progress and best stars are saved in `localStorage`.

## Controls
- **`W` / `S`** or **`↑` / `↓`**: Select a belt
- **`A` / `D`** or **`←` / `→`**: Slide the aperture (`300 px/s`)
- **`Q` / `E`** (or **Mouse Wheel**): Close / open the iris (`15`–`60` px at `50 px/s`)
- **`Space`** (or **Left Click**): Snap the shutter (`0.3s` cooldown)
- **`T`**: Skip Level 1 training guide
- **`M`**: Mute / unmute sound
- **`P`** or **`Esc`**: Pause / resume
- **`R`**: Restart current level immediately
- **`Enter`**: Start / retry

## Run Locally
Open `index.html` directly in any modern browser.

## Host on GitHub Pages
1. Commit and push `index.html`, `css/`, `js/`, `GAME-PLAN.md`, and `README.md` to your GitHub repository.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` (or `master`) and `/ (root)`, then click **Save**.
4. Wait ~1 minute and open the published GitHub Pages URL.

# Chronicle Aperture — Game Plan

## 1. Concept & Aesthetic
**Chronicle Aperture** is a 2D timing and spatial-puzzle browser game set on an **illuminated manuscript page**. Players operate a brass **iris shutter** to photograph and capture **silhouettes** riding parchment **conveyor belts** before their candlelight/gold-leaf glow fades away.

- **Setting**: Warm vellum parchment with marginalia borders, gilded scrollwork, sepia ink lines, and subtle paper grain.
- **Silhouettes**: Crisp ink figures carrying small fading lights (lantern glow / halo). Each light drains over time; capturing them before it goes dark preserves the figure in the manuscript.
- **Platform & Constraints**: HTML5 `<canvas>` (`960 × 540`) and plain JavaScript in the root `index.html`, `css/style.css`, and `js/game.js`. No external libraries or ES modules.

---

## 2. Core Mechanics

### Iris Shutter Capture
- The player moves the **iris shutter** (aimed with the mouse or keyboard) over the manuscript page.
- Triggering the shutter (click or `Space`) snaps the iris blades closed and briefly open, capturing any illuminated silhouette inside the aperture ring.
- Capturing a silhouette awards score based on how much light remained when snapped.
- If a silhouette's light fades completely before capture, it turns to ash/ink and counts as a miss.

### Belt Reversal Rule (Every 3rd Shutter Use)
- A brass counter tracks shutter clicks (`1 → 2 → 3`).
- On **every 3rd shutter use**, the mechanical pulse **reverses the direction of the conveyor belts adjacent to the shutter** (belts whose tracks are nearest to the aperture center).
- Visual feedback: a brief golden gear chime/flash, directional arrows flipping on the affected belts, and the counter resetting to `0`.

### Conveyor Belts
- Belts are drawn as stitched ribbon tracks with inked rollers and directional chevrons.
- Silhouettes enter from one end, ride along the belt at a steady speed, and drop off (or loop back) if not captured in time.
- Reversing a belt gives the player extra time to catch a fading silhouette—or can accidentally push another silhouette back into danger.

---

## 3. Level Design

### Level 1 — *The Marginalia Folio* (Calm Tutorial)
- **Belts**: **2 horizontal conveyor belts** (upper and lower).
- **Hazards**: None. No countdown timer—calm, untimed pace.
- **Goal**: Capture a set number of silhouettes to learn:
  1. Moving and snapping the iris shutter before lights fade.
  2. Tracking the 3-shot counter and seeing adjacent belts reverse on the 3rd shutter use.
- **Layout Notes**: Wide spacing between the two belts so the player can clearly see which belt is "next to" the shutter when it reverses.

### Level 2 — *The Inkwell Scriptorium* (Challenge)
- **Belts**: **3 conveyor belts** with mixed speeds and initial directions.
- **Moving Ink**: Living blobs/streams of dark sepia ink sweep across the manuscript page. Ink that touches a silhouette dims its light faster or briefly obscures the belt; ink crossing the shutter can temporarily smudge the view.
- **Timer**: A visible **hourglass / ink-ring countdown timer**. The player must capture the required quota of silhouettes before time runs out.
- **Strategy**: Use the 3rd-shot belt reversal intentionally to pull fading silhouettes away from moving ink or keep them inside the page long enough to capture.

---

## 4. Controls & HUD
- **Aim Shutter**: Mouse movement (with optional keyboard support if desired).
- **Snap Shutter**: Left-click or `Space`.
- **Restart Level**: `R`.
- **HUD Elements** (integrated into the manuscript margin):
  - Level title / folio number.
  - Capture progress (e.g., `Captured: 3 / 8`).
  - Shutter reversal counter (3 brass pips lighting up: `● ● ○`, pulsing gold on the 3rd shot).
  - Timer (Level 2 only).

---

## 5. Planned Implementation Notes
- Keep rendering cleanly layered on the `960 × 540` canvas:
  1. Parchment background & illuminated border.
  2. Conveyor belts, rollers, and directional arrows.
  3. Silhouettes with fading radial lights.
  4. Moving ink hazards (Level 2).
  5. Iris shutter blades, aim reticle, and snap flash/particles.
  6. Manuscript margin HUD and title/result overlays.

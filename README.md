# Mario Kart JS

A fully playable Mario Kart–style 3D racing game that runs entirely on your local machine. No installs, no build step, no internet needed — Three.js is bundled locally.

## How to play

Double-click `start-game.bat` (or just open `index.html` in any modern browser).

Optionally serve it instead:

```powershell
python -m http.server 8000
# then open http://localhost:8000
```

## Controls

| Key | Action |
| --- | --- |
| `↑` / `W` | Accelerate |
| `↓` / `S` | Brake / reverse |
| `←` `→` / `A` `D` | Steer |
| `SPACE` | Hop / hold to drift (charges mini-turbo: blue → orange sparks) |
| `SHIFT` or `E` | Use held item |
| `R` | Restart race |

## Features

- 3-lap Grand Prix on **Sunshine Circuit** against 7 AI opponents
- Arcade kart physics: drifting with 2-stage mini-turbos, hop, off-road slowdown
- Items: Mushroom, Triple Mushroom, Green Shell, Red Shell (homing), Banana, Star, Lightning — with rank-weighted item rolls (worse position = better items)
- AI with racing lines, corner braking, item usage, banana avoidance and rubber-banding
- Live HUD: position, lap, timer, speedometer, item slot, drift meter, minimap with all racers
- Procedural audio: engine, SFX and a chiptune music loop (WebAudio — no audio files)
- Wrong-way warning, kart collisions, spin-outs, results screen with final standings

## Tech

- Plain JavaScript + [Three.js](https://threejs.org/) r128 (bundled in `lib/`)
- All textures and sounds are generated procedurally at runtime

## Version

v1.0.1

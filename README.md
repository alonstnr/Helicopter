# Helicopter vs. Aliens 🚁👾

A retro arcade shooter built with vanilla JavaScript and HTML5 Canvas — no
dependencies, no build step, no asset files. Fly your helicopter and shoot
down the invading alien saucers before they shoot you down.

## Play

Open `index.html` directly in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / Arrow keys | Fly the helicopter |
| `Space` | Shoot (hold for autofire) |
| `P` | Pause / resume |
| `M` | Mute / unmute |
| `Enter` | Start / restart |

## Gameplay

- Alien saucers attack in waves from the right, weaving in sine patterns and
  firing plasma bolts aimed at you. Two enemy types: fast green **scouts**
  and tough purple **cruisers**.
- Each wave is bigger, faster, and angrier than the last.
- You have 3 lives, with brief invulnerability (blinking) after each hit.
  Getting rammed counts too — keep your distance.
- Kills score `points × wave number`. Your best score is saved locally.

All graphics are drawn with canvas primitives and all sound effects are
synthesized live with the Web Audio API.

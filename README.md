# S-013: The Last Night Shift

A first-person 3D survival horror game for the browser. You are locked inside S-013, a huge
furniture store, after closing. Survive until **6:00 AM**, or find a way out. Alone, or with
up to five friends.

**Play:** https://h9nm.github.io/S-013/

**Version 1.0.0.** Single player and online co-op (2–6 players).

## Play locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/ (any static host works, e.g. GitHub Pages or itch.io)
```

## The game

- **The store**: showroom (bedrooms, living rooms, kitchens), warehouse, tills, staff wing,
  security office, electrical room, break room, loading corridor, restaurant, cafeteria kitchen,
  manager's office, an underground storage with a parking garage, and a far east wing
  (children's department, bathrooms, lighting, home office, market hall).
- **Five creatures**, all generated in code and animated like stop-motion puppets:
  - **The Tall Man**: hunts by sight and sound, remembers where you hide, gets bolder every hour.
  - **The Customer** (3 AM on Normal, 1 AM on harder difficulties): a mannequin that only moves while nobody is looking at it.
  - **The Night Employee** (2 AM, Hard and up): carries a flashlight and opens staff doors. If it sees you it
    whistles, and every creature in earshot comes running.
  - **The Crawler** (4 AM): low and hard to see coming.
  - **The Unknown**: lives in the underground storage. Nearly invisible in the dark, it
    dissolves when you hold your flashlight on it.
- **Ways out** (puzzle solutions are randomised every night):
  - Ending A: survive until 6:00 AM.
  - Ending B: keycard, then fuse, then main breaker, then the emergency exit.
  - Ending C: the safe code is split across two notes. The safe holds the manager's car keys.
    Pour diesel into the generator, start it (loudly), and drive out through the parking gate.
  - Bad ending: drive off with something chasing you.
  - Secret ending: find the four VHS tapes and watch them on the security office VCR.
  - Every way out except waiting needs something from the far east wing: the spare fuse is always
    there, so is one half of the safe code, and so is one of the four tapes.
- **Survival**: hide in wardrobes, lockers, under beds and tables. Manage the flashlight battery.
  Use a 4-slot inventory. Throw items as distractions. Guns buy time but never kill. Select one to hold it, press Use to fire: two-shot
  stun guns (3 on Normal, fewer on harder difficulties), a reusable taser with cartridges, and a
  flare gun whose flares knock a creature down or, on a miss, burn and lure them away.
- **Store map** (M or the Map button): floor plan, departments, landmarks, you and your teammates.
- **Saving**: autosave, plus staff time clocks you can punch to save (in co-op too).
- **Keycard**: it glows, and the hint and the map (M) say which department it is lying in.
- **Difficulties**: four, from Normal to Hardcore (permadeath).
- **Look and feel**: analog VHS filter (can be switched off in Settings), a "low-res" option for
  slow devices, positional audio with room reverb, rare and sudden jumpscares.
- **Controls**: keyboard and mouse with rebindable keys, or touch controls on phones and tablets.
- **Assets**: all 3D models, textures and sounds are generated in code. No external assets.

## Co-op

Open **Co-op** in the menu. One player picks **Host a night** and gets a 5-letter code. Up to five
others enter that code under **Join**. When everyone is in, the host starts the night.
When the night ends, the host's **Play again together** starts a new night for the same group.
Co-op has checkpoints (not on Hardcore): the host saves one whenever everyone is alive and safe,
and anyone can punch a time clock for the group. If the whole group dies, the host's
**Load last checkpoint (together)** puts everyone back there, with what each of them carried.

How it works:

- The host's browser runs the night: creatures, doors, items, puzzles and the clock.
- Guests send their own movement and actions, and draw what the host sends back about
  15 times a second.
- The browsers connect directly to each other (WebRTC through PeerJS). The free public PeerJS
  server only introduces them, so there is no game server to run or pay for.
- The creatures go after whoever is closest. A player who dies watches the others.

Limits:

- A few strict networks (some corporate or school networks, some mobile carriers) block direct
  browser-to-browser connections. On those, joining fails.
- Lag depends on the host's connection.
- To use your own matchmaking server, run `npx peerjs --port 9000` and open the game with
  `?peer=yourhost:9000`.

## Code structure

```
src/core      Game loop, input, settings, difficulty, puzzles and endings (Story)
src/world     Map layout, materials, furniture, level build (incl. EastWing, NewWing), doors and hiding spots
src/ai        Grid navigation (A*), line of sight, sound occlusion
src/monsters  Creature models (stop-motion core in Flesh.ts) and AI
src/player    First-person controller, flashlight, inventory, hiding
src/net       Co-op: PeerJS link, lobby, host snapshots, remote players
src/systems   Procedural positional audio, analog VHS post-process, saves
src/ui        HUD, menus, settings, keypad, touch controls
```

## Roadmap

1. ~~Playable foundation~~
2. ~~Complete environment~~
3. ~~Remaining monsters~~
4. ~~Full gameplay: puzzles, randomised solutions, secret and bad endings, save points~~
5. ~~Online multiplayer, 2–6 players~~
6. ~~Polish~~
7. ~~Public release (1.0.0)~~

## Release on itch.io

Each GitHub release has `s013-web-<version>.zip` attached, which is the contents of `dist/`.
On itch.io, create an HTML project, upload the zip, and tick "This file will be played in the
browser".

## Top10

This repository's Pages site also hosts **Top10**, an Arabic "guess the top ten" party game:
https://h9nm.github.io/S-013/top10/

Only its built files live here, in `public/top10/` (copied as-is into the site). Its source code
is on the `top10-source` branch.

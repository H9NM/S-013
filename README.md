# S-013: The Last Night Shift

A first-person 3D survival horror game for the browser. You are locked inside S-013, a huge
furniture store, after closing. Survive until **6:00 AM**, or find a way out.

**Status: Milestone 1 (playable foundation), single player.**

## Play locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/ (any static host works)
```

## What works now (tested)

- Real-time first-person movement: walk, sprint with stamina, crouch, crawl, jump, collision
- Interconnected map: warehouse, bedrooms, living rooms, kitchens, entrance and tills, staff corridor,
  security office, electrical room, break room, loading corridor
- Doors, keycard doors, readable notes, section signs as landmarks
- Hiding in wardrobes, lockers, under beds and under tables (enter and leave physically)
- Flashlight with a draining battery, 4-slot inventory, batteries, first aid, throwable distractions
- **The Tall Man**: an articulated procedural 3D monster with walk, run, search and attack animation,
  jaw and head tracking. AI states: idle, patrol, watch, suspicious, investigate, search, hunt, chase,
  attack, lost target, return. Sight with 2.5D line of sight, lighting and stance; hearing with
  wall and door muffling; memory of last position, hiding spots it saw you use, and activity "heat"
- Game clock from 12:00 AM to 6:00 AM with hourly escalation and random horror events
- Both endings: survive until 6 AM, or escape (keycard → fuse → breaker → emergency exit)
- Four difficulties that change perception, memory, search thoroughness, damage and supplies
- Death, restart, pause, settings (sensitivity, FOV, brightness, quality, volumes, key rebinding)
- Mobile touch controls (joystick, look by drag, action buttons)
- All 3D models, textures and sounds are generated in code. No external assets.

## Code structure

```
src/core      Game loop, input, settings, difficulty
src/world     Map layout, materials, furniture, level build, doors and hiding spots
src/ai        Grid navigation (A*), line of sight, sound occlusion
src/monsters  The Tall Man: model + animation, and AI
src/player    First-person controller, flashlight, inventory, hiding
src/systems   Procedural positional audio
src/ui        HUD, menus, settings, touch controls
```

## Roadmap

1. ~~Playable foundation~~ (this version)
2. Complete environment: restaurant, cafeteria kitchen, manager's office, underground storage, parking
3. Remaining monsters: The Customer, The Night Employee, The Unknown (The Crawler is in: arrives at 3:00 AM)
4. Full gameplay: more puzzles, randomised solutions, secret and bad endings, save points
5. Online multiplayer, 2–6 players
6. Polish: graphics, animation, sound, performance
7. Public release

### Multiplayer: what it needs

Multiplayer is **not** in this build. Real online play needs a server that stays running and
supports WebSockets: for example Node.js + Colyseus hosted on Fly.io, Railway or Render (from roughly
$5/month). The server runs the monsters, doors and clock; the browsers only send input and draw.
A static page host alone cannot do this.

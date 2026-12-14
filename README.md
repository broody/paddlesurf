# Puaʻena Point

A third-person stand-up paddle surfing game built with Three.js and Vite. Surf with a simulated lineup or practice alone.

![A stand-up paddle surfer carving inside a turquoise barrel on the outer reef at Puaʻena Point](docs/images/puaena-barrel.jpg)

The default Point beach launch is a playable sandy opening directly east of HMH. The original launch at the end of Kahalewai Pl remains available in the pause menu. Distances in the game are in metres.

The low-poly coast draws on [aerial and beach views of Puaʻena Point](https://www.jordanoutside.com/puaena-point-beach-park-oahu-hawaii) and [photos from under the ironwoods](https://www.lotsafunmaps.com/Oahu/Puaena_Point_Beach_Park_Haleiwa.html). The trees leave an opening near HMH for gameplay. The reef colors, rock shelves, waterfront buildings and distant skyline are artistic approximations. The underwater patches are visual cues only and leave the paddle routes open.

## Matching the bay

The 1670 × 1588 satellite screenshot has a 500 ft (152.4 m) bar spanning 212 pixels. The 1338 × 1242 park map shares the same north-up orientation. Matching the memorial, surf school, Maeaea and harbor pins gives an approximate scale of 0.761 m per pixel on the park map. Both references share an origin at the sandy Kahalewai entry. The coast follows the park map and continues onto the satellite trace beyond its edges. Short stretches obscured by labels are interpolated. The breaks are estimates based on the player's description.

The chart draws the polyline in `src/bay.js` directly. A one-metre grid records the distance to the nearest shore, positive in water and negative inland. The beach mesh, surf, foam, sound and board collisions use those same samples. This preserves the sheltered water behind the Kahalewai spit. The game has no live weather or surveyed reef data.

## Play locally

Use Node.js 22.12 or newer. Run `npm ci` and `npm run dev`, then open the local address Vite prints. The browser needs WebGL 2.

1. **Launch.** Hold **W** to walk into the shallows. The rider lowers the board and steps on. Release the walking key before adjusting your stance.
2. **Paddle.** Alternate **Q** (left) and **E** (right). Hold through the reach until the stroke bar fills, then release and switch. Each press gives one pull. As you alternate sides, the rider swings the blade ahead of the board and slides his hands along the shaft. If you stop paddling, he lowers it to rest. Releasing early makes a shorter stroke. A tap before the blade enters the water gives no push.

   **Rhythm.** Aim for one deep pull per second, alternating sides. The meter shows which side to use next. From a standstill the first full pull gets you moving at about 4 km/h. Each pull carries more speed into the next. The first sets the beat, then each clean switch adds 3% drive until the fifth pull earns the full 12%. The timing window is 0.78–1.16 seconds between full pulls. A short stroke, long pause, repeat on the same side, sweep or pivot breaks the sequence. At full rhythm the board can briefly reach about 17 km/h. The crests travel at 20.9 km/h, ten seconds apart.

3. **Steer.** Use **A / ←** for a wide left sweep that turns the nose right, or **D / →** for the opposite. Shorten the sweep for a small correction. The board coasts between pulls.
4. **Balance.** **W / ↑** moves your feet toward the nose. **S / ↓** moves them toward the tail. Release to keep your position. The vertical gauge follows the surfer, with the nose at the top. Keep the dot in the green band. The arrow shows which way to shift. Orange warns of a fall. Speed expands the stable range, while a steep face narrows the ideal band.

   **Board ring only.** Press **B** or turn off **Show rider gauges** in the pause menu to hide the floating balance, pull and rhythm displays. The ring on the deck stays visible. A high dot means shift back, a low dot means shift forward, and green means you're on target. The browser remembers this setting. Coaching tips have a separate switch.

5. **Cross swells.** On the way out, press **S** for about a third of a second as a larger swell approaches. Release when the glide cue appears. The rider stays back until you move. Press **W** to center your stance as the nose clears the crest. If you leave your weight forward the nose can dive underwater and throw you off. Small waves in the bay need no special step.
6. **Catch.** Press **Space** to turn toward shore. Hold **Shift** to watch the swell. Aim within about 18° of straight down the face on small waves and 23° on big ones. From rest, start alternating deep pulls about 3 seconds before the crest in the bay and 4 seconds out on the reefs. A fast approach on a steep, open face can widen the angle to about 45°.

   During **Drive**, ease forward with **W**. Each reach briefly loads the nose. Good positioning lets you catch with less speed, and fast pulls can make up for a small weight error. A recent deep pull is still required. On a small wave keep a little weight forward. On a steep wave watch for **Lift** and use **S** to follow the green band toward the tail while you finish the pull. You have a moment to correct a diving nose before you pearl. The board accelerates as the back foot plants.

7. **Ride.** The rider steps into a surf stance. Carve with **A / D**. The camera swings shoreward on takeoff and follows the opposite side of each carve so you can see down the line. Tap **Shift** for a closer view of yourself from the open end of the barrel. Tap again to return to automatic tracking. Drag to look around and release to resume the selected view. Each new ride starts in automatic mode. Shift forward to accelerate or back for tighter turns. Move back before the nose pearls. Keep shifting back to slip off the wave. Use **Space** to turn out again or coast to the beach.

8. **Recover.** Release any held balance key after a fall. Once you surface, hold **W / ↑** to swim to the board or **S / ↓** to pull it back using the ankle leash. You can switch between them. The distance cue shows how far you have to go to reach the rail. On touch, hold **Swim** or **Pull leash**.

On a touchscreen use **Pull L/R**, **Sweep L/R**, **Nose**, **Tail**, and **Turn**. On a wave, tap **View** to toggle the barrel camera. Drag the view to look around. **Esc** or **C** opens the pause menu with session stats, a coaching toggle and restart. Touch controls appear on phones and tablets. The original instrumental “Morning Glide” starts with the first movement input. The music note toggles the track. The speaker independently toggles the wave and paddle effects, which start on your first move. Each blade entry, pull and lift sounds on the side you paddle. Surf builds near a breaking wave and goes muffled underwater. Both audio controls keep their settings through pauses and restarts.

## Sharing a wave

Open **Esc → Lineup** to pick Solo, Quiet (8), Normal (20, default), or Packed (34). These counts cover the whole map. Choose **HMH** for a quick start near a group of surfers. Changing the crowd resets the other surfers while keeping your own position. Restarting a session randomizes the lineup.

White dots on the minimap are nearby surfers. Orange dots are riding. Longboarders paddle into smaller waves earlier. Shortboarders need a steeper face, turn more sharply, and often miss small swells. Watch for surfers paddling back out, duck diving or rolling their boards under a wave.

Surfers can give way or drop in, depending on who's already riding, their position at the peak and their temperament. A glancing bump can slow you down. A fast collision on a wave can throw both riders off. Someone you cut off may still be annoyed when you see them again.

Nearby surfers wave, cheer or shout. The pause menu has separate switches for swearing and voices. Speech bubbles work without audio. Spoken lines use local English voices when available in your browser after a movement input. The speaker button also mutes nearby splashes and voices.

## Exploring the bay

Press **Esc** for a north-up chart, the swell selector, and practice starts. The local minimap faces west with north on the right. Faraway diamonds stay on its rim to show the direction. Chart distances follow your selected launch. The table uses straight-line distances from Point beach.

| Location | Distance | Wave faces |
| --- | ---: | --- |
| Exposed rock off Maeaea | 198 m | 1–2 ft |
| Gold diamond by the HMH label | 151 m | 10 ft |
| Cyan diamond around the bend | 296 m | 15 ft |

From Point beach, paddle west to gold, then northwest toward cyan to get around the point. For small practice waves select **Kahalewai Pl** and paddle about 70 m southwest to the orange diamond. The car-sized rock is solid. Leave room to pass it, especially when surfing.

**Big day** is the default. Wave faces average 10 ft at HMH and 15 ft at the outer reef, with a stronger wave every sixth crest outside. Choose **Good day** for 5–6 ft at HMH and 6–7 ft outside. The rock and launch stay sheltered in both conditions. A yellow crest line marks a big set and orange segments show the breaking lip. The falling lip and heavy whitewater knock you off whether you are paddling or surfing.

Catch the wave facing shore. When the lip starts pitching, hold **D** for about 0.6 seconds and release to ride along the open shoulder. A straight line through the middle puts the rider under the collapsing lip. A big wave carries the loose board farther toward shore than a flat-water spill. The leash can tug the rider along behind it. Once you reach the rail, the rider braces on the paddle, climbs to his knees and stands one foot at a time over about two seconds. Alternate **Q** and **E** to resume paddling once he stands.

The 9′2″ × 29″ × 4.1″ carbon-epoxy board is a Three.js model based on the player’s board photo. It has a blue laminate, dark rails, a narrow squash tail, three fins, a silver nose medallion and a single diamond-textured traction pad. The rider carries it under the left arm by its center handle with the paddle blade pointing forward.

## Develop and verify

- `npm test` exercises the simulation at a fixed 90 Hz, including stroke timing, stance placement, flat-water falls, wave alignment, 40 takeoff timings, a missed wave, a wipeout, recovery, a second paddle-out, landing, map scale, rock collision, access to both reefs, swell sizes, offshore closeouts and successful escapes.
- `npm run check` launches a separate local server and Playwright with installed Google Chrome. It checks the phone menu and plays through a desktop ride, restart, practice locations, a big-day offshore takeoff, wipeout and recovery. Screenshots go in `test-results/`.
- `npm run build` creates the deployable static site in `dist/`.

The crowd simulation in `src/lineup.js` uses the same crest, wave height, and breaking sections as the player. `src/surfers.js` batches the NPC rigs and board shapes with Three.js instancing. The lineup tests inject a seeded random generator for repeatable rides, drop-ins and collisions.

Stroke timing, grip targets, and two-bone arm animation are in `src/paddle.js`. The rider takes one step at a time in `src/stance.js`, with foot placements for crossing swells, takeoff, trim and carving. The main physics functions live in `src/surf.js`. The two map views live in `src/chart.js`. The ocean vertex shader in `src/ocean.js` mirrors the wave equation. Keep the two in sync when tuning the wave profile. The board samples the water under the nose, tail, rails and center to keep the deck above a steep face. The camera, blade contact and rider use the same floating position. A small correction toward the wave face helps the player stay on a ride while turning. The separate curled mesh in `src/barrels.js` uses the same moving break profile as the collision check. The scenery, character, board and ocean sounds are generated locally. The music loop is bundled with the game.

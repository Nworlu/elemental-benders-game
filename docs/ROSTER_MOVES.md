# New heroes: fighting styles, moves and animations

The plan for the 12 new heroes: what each one fights like, what makes them
different, and which Mixamo animations to download for them.

## What every hero already has (no download needed)

Every hero rigged in Mixamo with the standard skeleton plays the shared clips
(`src/game/animation/clips.ts`):

- **Moving:** idle, walk, run, jump, fall, land, roll
- **Taking hits:** hit reaction, parry guard, stunned, knocked down, getting up, knockouts
- **Air:** flying, the double-jump flip, the brake push

So none of the 12 needs animation just to be playable. They need animation to
fight in their **own style**: a stance and about 10 to 15 attack clips each.

## How to download clips

1. Upload the hero's rigged character to Mixamo, so the preview shows them.
2. Search for each clip below. Names vary, so pick the closest match. If
   nothing comes close, skip it: a move can often be cut from a clip the
   project already has (see `public/animations/`), or from a different clip.
3. Download as **FBX, Without Skin, 30 fps**.
4. Turn **In Place** on for anything that travels.
5. Save into `assets-src/<name>/clips/` and name each file after its move, for
   example `chain-punch.fbx`.

## Moves every hero gets

Every hero gets the same set of moves:

- a light combo and a heavy combo
- combos for moving forward, back, right and left
- an air combo and a slam
- a shot (a ranged chain)
- a special, an evade and an ultimate

The plans below give each hero's character: a stance, a **signature
mechanic** no one else has, and their own special and ultimate.

---

## Fire

### Kenzo · Karate · "One strike"
- **Feel:** still and patient, then one explosive straight-line strike. Few
  moves, each heavy and exact.
- **Signature mechanic:** *Kime*. Hold heavy to charge a breaking punch: the
  longer the hold, the more damage. At full charge it breaks any guard, with a
  burst of flame through the target.
- **Special:** Dragon Line, a straight lunge punch that leaves a trail of fire
  along the ground.
- **Ultimate:** Thousand Embers, a rush of reverse punches ending in one
  flaming knife-hand.
- **Mixamo search:** Fighting Idle (a low stance), Punching (reverse punch),
  Jab Cross, Side Kick, Front Kick, Roundhouse Kick, Spinning Back Kick, Taunt
  (bow), Elbow Punch.
- **Already in the project:** the kata is `public/animations/combat/kata.fbx`.
  The knife-hand strike is cut from the slashes in
  `public/animations/combat/knifefight.fbx` (no knife is drawn); the backup is
  `library/mutant-swiping.fbx`.

### Rin · Muay Thai · "Eight limbs"
- **Feel:** forward and relentless at close range: elbows, knees, shin kicks.
- **Signature mechanic:** *Clinch*. A grab at close range holds the opponent
  for a chain of burning knees (mash attack). The opponent breaks free by
  mashing too.
- **Special:** Burning Elbow, a spinning back elbow that sets them alight
  (damage over a few seconds).
- **Ultimate:** Eight Limbs Inferno, a clinch into knees, elbows and a
  jumping knee that explodes.
- **Mixamo search:** Muay Thai idle / Boxing idle, Knee Kick Lead, Illegal
  Elbow Punch, Elbow Punch, Mma Kick, Low Kick, Flying Knee / Jump Attack,
  Hook, Teep / Front Kick, Clinch / Grab.

### Zhara · Kalaripayattu · "Fire dancer"
- **Feel:** wide, leaping and acrobatic, sweeping her cape. She fights from
  mid range and changes height all the time.
- **Signature mechanic:** *Flame cape*. A cape spin that **sends shots back**
  at the shooter, the counter to zoners.
- **Special:** Phoenix Leap, a high leap that lands in a ring of fire.
- **Ultimate:** Wings of the Sun, where her cape opens into burning wings and
  she dives down through the opponent.
- **Mixamo search:** Martial Arts Kick (high), Butterfly Kick, Jumping Front
  Kick, Spin / Pirouette, Inside / Outside Crescent Kick, Leg Sweep, Kip Up,
  Backflip, Flying Kick, Dance spin (for the cape).

## Water

### Mei · Wing Chun · "The centre line"
- **Feel:** close, very fast, straight punches down the middle. She rarely
  backs off.
- **Signature mechanic:** *Trap*. Her parry window is longer and turns into a
  **trap**: block a strike at the right time and she pins the arm, then runs
  a chain-punch flurry.
- **Special:** Chain Torrent, rapid chain punches, each one firing a small
  water bolt.
- **Ultimate:** Thousand Drops, a trap into a water chain-punch rush, ending
  in a palm that freezes them.
- **Mixamo search:** Wing Chun / Kung Fu idle, Chain Punch / Quad Punch,
  Punching, Palm Strike / Push, Body Block, Center Block, Low Front Kick, Side
  Kick (low), Elbow Punch.

### Isen · Aikido · "Redirect"
- **Feel:** calm, waits for the opponent. He has few attacks of his own and
  turns theirs against them.
- **Signature mechanic:** *Counter stance*. While he holds it, any blow that
  reaches him is turned into a **throw**: the opponent is sent flying and
  lands on ice.
- **Special:** Returning Tide, a water ring that pulls the opponent in toward
  him.
- **Ultimate:** Still Water, where time slows around him and he throws them
  three times, then freezes them.
- **Mixamo search:** Tai Chi (have it), Block / Parry, Throw / Hip Throw,
  Receiving / Dodge, Palm Strike, Two Hand Push, Sidestep, Turn / Pivot.

### Sora · Drunken Fist · "Unpredictable"
- **Feel:** swaying and stumbling, then sudden lashes from odd angles. He
  carries a water gourd.
- **Signature mechanic:** *Sway*. While he sways, attacks sometimes slip past
  him (a dodge built into his idle). Drinking from the gourd refills his water
  and makes his next move stronger.
- **Special:** Spray, a mouthful of water sprayed as a cone of ice shards.
- **Ultimate:** Drunken Tide, a stumbling flurry where every lurch throws a
  water whip, ending in a wave.
- **Mixamo search:** Drunk Idle, Drunk Walk, Stumble, Drinking, Spin Kick,
  Leg Sweep, Back Fist / Hook, Falling / Rolling (on purpose), Kip Up,
  Cartwheel.

## Earth

### Bayo · Gidigbo and wrestling · "The catch"
- **Feel:** he walks you down and throws you. His strikes are short and the
  real damage is in his grabs.
- **Signature mechanic:** *Command grab*. A grab that can't be blocked, so it
  beats a turtling opponent. He slams them into the ground, which cracks.
- **Special:** Earth Pull, where the ground under the opponent slides them
  toward him, into grab range.
- **Ultimate:** Earthquake Suplex, a grab, then a suplex that splits the arena
  floor.
- **Mixamo search:** Wrestling idle / Grappling, Grab and Slam (Toren has
  one), Throw, Suplex / Body Slam, Shoulder Charge / Tackle, Headbutt, Push,
  Stomp, Taunt (chest beat).

### Batu · Sumo · "The wall"
- **Feel:** huge and slow, but nothing stops him once he's moving. He fights
  for space and pushes you off it.
- **Signature mechanic:** *Armour*. His heavy moves **don't flinch** when hit
  (super armour). His open-hand shoves push the opponent much further than
  anyone else's.
- **Special:** Shiko Stomp, a stomp that sends a shockwave along the ground.
- **Ultimate:** Mountain Charge, a charge that carries the opponent across
  the arena into a rock wall that comes up from the ground.
- **Mixamo search:** Sumo idle / Sumo stance, Stomp, Push / Two Hand Push,
  Shove, Charge / Run Tackle, Belly / Body Bump, Grab, Taunt (a stomp and a
  roar).

### Dara · Bajiquan · "Close explosions"
- **Feel:** short-range power, all elbows, shoulders and stamping steps, with
  stone gauntlets that grow on her forearms.
- **Signature mechanic:** *Stone gauntlets*. Each hit she lands adds stone to
  her arms, up to 3 layers. Every layer makes her blows heavier, and she can
  spend them on one big shoulder charge.
- **Special:** Iron Mountain, a shoulder charge (*tie shan kao*) that sends
  the opponent flying.
- **Ultimate:** Eight Extremes, a flurry of elbows, knees and shoulders
  ending in a stamp that buries them up to the waist.
- **Mixamo search:** Kung Fu idle (low), Elbow Punch, Shoulder Charge, Stomp,
  Uppercut, Knee Kick, Double Palm / Push, Body Block, Hook Punch.

## Air

### Hana · Taekwondo · "All kicks"
- **Feel:** long legs and long range. She bounces on her toes, and her kicks
  chain into the air.
- **Signature mechanic:** *Air chain*. Her kicks juggle: a rising kick lifts
  the opponent, and she can follow them up for a chain of kicks in mid-air.
- **Special:** Tornado Kick, a 360° jumping kick that throws a wind blade.
- **Ultimate:** Hundred Wind Kicks, a juggle into a storm of kicks in the air,
  ending in an axe kick down.
- **Mixamo search:** Taekwondo idle / Bouncing stance, Roundhouse Kick, Side
  Kick, Axe Kick, Back Kick, Tornado / 540 Kick, Hurricane Kick, Jump Kick,
  Scissor Kick, Front Kick.

### Vey · Crane kung fu · "Balance"
- **Feel:** standing on one leg, still and light. Wing blocks and fast pecking
  strikes.
- **Signature mechanic:** *Crane stance*. In crane stance his wing block
  **sends shots back** and his next strike is quicker. While he holds it he
  slowly glides off the ground.
- **Special:** Crane's Beak, a quick pecking strike at range that pierces
  with a needle of air.
- **Ultimate:** Crane Ascends, where he rises into the air and dives down in a
  spiral, three times.
- **Mixamo search:** Crane pose / One leg balance, Kung Fu idle, Palm Strike,
  Block, Inside Crescent Kick, Front Kick, Jump, Hover / Floating, Tai Chi.

### Nami · Breaking and wind dance · "Spin"
- **Feel:** low to the ground, always spinning. Her power moves throw small
  tornadoes.
- **Signature mechanic:** *Momentum*. Her spins build momentum: each spin move
  in a row is faster and pulls harder, and her freezes stop and stun.
- **Special:** Cyclone, a windmill on the floor that becomes a tornado and
  pulls the opponent in.
- **Ultimate:** Cyclone Cipher, a chain of power moves (flare, windmill,
  head spin) ending in a freeze and a burst of wind.
- **Mixamo search:** Breakdance Uprock (her idle), Breakdance Freeze (a few),
  Flair, Windmill, Headspin, Footwork / 6 Step, Kip Up, Backflip, Breakdance
  Ending.

---

## What has to be built into the game

The engine already has strikes, leaps, shots, dashes, waves, ice, tornadoes,
explosions and ultimates. Nine of the signature mechanics are new:

| Mechanic | Heroes | What it does |
|---|---|---|
| Hold to charge | Kenzo | Damage and guard break grow with the hold |
| Grab / throw | Bayo, Rin (clinch), Isen (throw) | Can't be blocked; holds and moves the opponent |
| Counter stance | Isen, Mei (trap) | A blow that lands during it turns into your move |
| Super armour | Batu, Dara (charge) | The move doesn't flinch when hit |
| Shots sent back | Zhara, Vey | Turns a shot around at the shooter |
| Burning | Rin | Damage over a few seconds |
| Air juggle | Hana | Follow the opponent into the air |
| Stacks | Dara (stone), Nami (momentum), Sora (gourd) | Built by playing; spent on stronger moves |
| Slowed time | Isen (ultimate) | Slows everything but him |

## Suggested order

Build one hero per element first, each bringing one new mechanic:

1. **Kenzo** (charge)
2. **Mei** (counter/trap)
3. **Bayo** (grab)
4. **Hana** (air juggle)

That builds four of the mechanics, and the other eight heroes then reuse them.

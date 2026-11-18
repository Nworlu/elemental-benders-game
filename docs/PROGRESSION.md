# Progression

What a player earns by fighting. **Everything it unlocks is an option, never
an advantage**: no level adds damage, health or speed, and everything the game
had before progression stays free.

## Two kinds of level

| | Earned by | Top | Unlocks |
|---|---|---|---|
| **Player level** | every fight, with any fighter | 30 | victory poses (every fighter); in the creator, new gear (armbands, circlet, gauntlets, tassets, shoulder guards), finishes (silk, metallic, glow), eight new moves for combos, and an alternate special for each element (level 12) |
| **Mastery** | fighting as that fighter | 10 | that fighter's titles (named after its element: *Flame Initiate* … *Flame Grandmaster*) and its badge (bronze at 3, silver at 6, gold at 10) |

Experience comes from fights (versus the CPU and online) and from challenges.
**Training earns nothing.**

A match pays: 100 for a win, 60 for a draw, 40 for a loss; 20 per round won;
25 per flawless round. Against the CPU this is multiplied by difficulty (Easy
×0.75, Medium ×1, Hard ×1.3, Impossible ×1.7); online ×1.25. The same amount
goes to the player and to the fighter's mastery. Challenges add their bonus
once, when done.

## Challenges

Fifteen, in `src/game/progress/challenges.ts`: most add up across matches
(land 25 specials, parry 20 attacks), a few are one moment (win a round
without losing health). Each one done pays bonus experience and unlocks a
title anyone can wear.

## Where things are

- `src/game/progress/progress.ts`: the progress record, level curves, a match's reward, reading and merging saves. Pure; tested in `progress.test.ts`.
- `challenges.ts`, `unlocks.ts` (titles, badges, what is unlocked when), `poses.ts` (the victory poses: cuts of clips the game already has).
- `matchStats.ts`: counts what the player does in a match (the hit pipeline in `fighters/fighter.ts` and the rounds in `match/matchStore.ts` call it).
- `progressStore.ts`: keeps it, **for signed-in players only**, in Firestore `users/<uid>/progress/main` (see `firestore.rules`). Every tab and device follows that copy live. A match is never saved as a whole record (two tabs would undo each other): it goes into a queue in this browser and is added to the account's copy in a transaction, once (its id is kept in `applied`), so retries, a second tab and matches played offline all count exactly once. A guest's progress is shown for the visit only; signing in during the visit brings those matches into the account.
- Screens: the results panel after a match (`components/ui/MatchRewards.tsx`) and **Progress** on the main menu (`ProgressScreen.tsx`), where each fighter's title and victory pose are chosen.
- Online, each player's title and pose travel in the hello message (`net/net.ts`) and are checked on arrival.

Any colour was already free in the creator (its colour picker), so the look
unlocks are things it could not do: gear pieces, and finishes that change the
material (silk makes the cloth glossy; metallic and glow work on the belt,
shoes and gear, in the recolour shader in `custom/applyLook.ts`). A fighter
keeps what it wears even if its player is signed out; only picking is locked.

The new moves (`UNLOCKABLE_MOVES` in `data/libraryMoves.ts`) are strikes cut
from the long practice recordings that no other move used: a body hook, an
overhand, a rising uppercut, a sweeping knife-hand, a downward chop, a spear
hand, a boxer's left hook and a rising cross. They are in the creator's pool
(so a fighter using one always loads), but a new fighter is never given one,
and the creator offers each only from its level. The alternate specials
(`at` in `custom/specials.ts`) are built on them: Searing Chop, Tide
Splitter, Fault Line and Cutting Wind.

## Adding an unlock

Add it to the table with its `at` (`{ level }`, `{ mastery }` or `{ challenge }`).
A victory pose is a clip cut in `poses.ts` that ends standing; it is loaded
with the fighters on the loading screen.

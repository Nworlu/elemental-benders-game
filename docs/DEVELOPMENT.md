# Development Guide

## 1. Prerequisites

-   macOS, Windows, or Linux.
-   Node.js (use a current supported LTS release where practical).
-   npm.
-   Git.
-   A modern desktop browser with WebGL support.
-   Code editor such as VS Code.

The current development machine check supplied for this project: -
Node.js: `v24.18.0` - npm: `v11.16.0`

We chose **npm** as the package manager. Use npm commands consistently;
do not mix npm, pnpm, and yarn lockfiles.

## 2. Create the application

From the directory where you keep projects, run:

``` bash
npx create-next-app@latest elemental-benders --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
```

If the installer asks optional setup questions, choose the options
consistent with the command above. If a question differs, stop and
review it rather than guessing.

Enter the project:

``` bash
cd elemental-benders
```

Start the development server:

``` bash
npm run dev
```

Open `http://localhost:3000` in your browser. Stop the server with
`Ctrl + C`.

## 3. Install 3D dependencies --- when Milestone 1 reaches this task

After the Next.js app is created and verified, install:

``` bash
npm install three @react-three/fiber @react-three/drei
npm install @react-three/rapier
npm install -D @types/three
```

Why: - `three`: the underlying 3D engine. - `@react-three/fiber`:
renders Three.js scenes using React components. - `@react-three/drei`:
common helpers for cameras, controls, loaders, and scene utilities. -
`@react-three/rapier`: physics integration. - `@types/three`: TypeScript
definitions for Three.js.

Install these only when ready for the 3D scene, not before confirming
the basic app works.

## 4. Development commands

``` bash
npm run dev       # Start local development
npm run build     # Create a production build
npm run start     # Run the production build locally
npm run lint      # Run ESLint
npm test          # Run unit tests once (Vitest)
npx vitest        # Run unit tests in watch mode
npm run assets:characters -- <raw-dir>   # Rebuild character files (ASSET_WORKFLOW.md)
```

Unit tests live next to the code they test, as `*.test.ts`. They cover
pure logic only (`src/game/core/` and other modules with no React,
Three.js, or Rapier imports); movement, camera, and combat feel are
checked by playing.

## 5. Git workflow

The project lives in a private GitHub repository. Check local state at
any time with `git status`.

Branches:

-   `main` only receives completed milestones.
-   Each milestone has its own branch, created from `main`
    (`milestone-1`, `milestone-2`, ...), and a pull request into `main`.
    The pull request stays open while the milestone is in progress and
    is merged when the milestone's acceptance check passes.
-   If a milestone starts before the previous one is in `main` (its
    acceptance check is still pending), branch it from the previous
    milestone branch and point its pull request at that branch. Once the
    previous milestone merges into `main`, retarget the pull request to
    `main`. Milestone 3 started this way from `milestone-2`.
-   Each phase of work inside a milestone has its own branch, created
    from the milestone branch and named after its backlog task (for
    example `m1/m1-05-game-canvas`). When the phase's check passes, it
    is merged back into the milestone branch with `git merge --no-ff`.
    Tasks that change no files (such as M1-03) do not need a branch.

Git cannot hold a branch named `milestone-1` and another named
`milestone-1/...` at the same time, so phase branches use the short
`m1/` prefix.

One phase, start to finish:

``` bash
git checkout milestone-1
git checkout -b m1/m1-05-game-canvas
# make and test the change, then commit
git checkout milestone-1
git merge --no-ff m1/m1-05-game-canvas
git push origin milestone-1 m1/m1-05-game-canvas
```

Commits and pull requests carry only the developer's name: no AI
co-author lines and no "generated with" footers.

Every phase updates [HANDOFF.md](HANDOFF.md) in the same commit as the
change it describes, so the file always matches the code.

Commit after each meaningful, working step. Never commit `.env`
secrets, API keys, or credentials.

## 6. Environment variables

When backend services are introduced, use `.env.local` for local
development and keep it out of version control. Add only public
variables with the `NEXT_PUBLIC_` prefix. Never put database
credentials, private API keys, or server secrets in a public variable.

## 7. Coding conventions

-   TypeScript for game and application code.
-   Prefer small components and focused modules.
-   Keep ability definitions in data/config files.
-   Keep simulation logic separate from UI presentation.
-   Avoid frame-by-frame React state updates.
-   Use descriptive names and explicit types.
-   Add comments for non-obvious game math or physics behavior.
-   Avoid premature abstractions; refactor when a second real use case
    appears.

## 8. Step-by-step collaboration protocol

For each development step: 1. State the goal. 2. Explain why the step is
needed. 3. Give one command or a small set of related edits. 4. Explain
every new file and important code section. 5. Ask the developer to run
it. 6. Review the result or error. 7. Fix issues before continuing. 8.
Confirm the acceptance check.

Do not skip ahead or dump the entire game implementation at once.

## 9. Current status

Track progress with the checkboxes in [BACKLOG.md](BACKLOG.md). That
file is the source of truth for what is done; the first unchecked task
is the next one.

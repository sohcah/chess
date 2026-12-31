# Chess openings practice

A browser game for practising chess openings. Play the right move each time; a wrong one costs a life and is taken back so you can try again.

## Run it

```sh
yarn install
yarn dev      # development
yarn build    # site in dist/
yarn test
yarn deploy   # build, test, update the database and publish to Cloudflare Workers
```

Put `INVITE_CODE=something` in `.dev.vars` to be able to create accounts locally. The live code is a secret: `npx wrangler secret put INVITE_CODE`.

## Accounts

Playing needs no account. Signing in keeps your games, and adds the strength colours, the weakest and strongest modes, and the recap list. Settings stay in the browser.

- `worker/index.ts` answers `/api/`, with a D1 database described in `migrations/`. Everything else is a static file.
- Sign-in is by passkey only, using SimpleWebAuthn. No email address or password is stored. A passkey belongs to one hostname, so accounts don't work on the `workers.dev` address.
- Creating an account needs the invite code. Someone who loses their passkey can get back in with a one-off code from `yarn recovery-code <name>`, entered in place of the invite code.
- **Strength** (`src/strength.ts`) is the average number of right moves over the last three games with an opening, for each colour separately. Ten or more is full green. Games ended early don't count unless they had already reached ten. A game counts towards the opening it aimed for and, if it got there, the last one it reached.
- **Your games**, in the account menu, lists every saved game and steps through its moves and mistakes.
- **Same again** and recap games repeat the opponent's earlier replies for as long as you reach the same positions.

## How it decides

- **Right moves:** Stockfish 19 (lite, single-threaded) runs in the browser at depth 16, up to 1.5 seconds a search. That is too rough to separate good moves, so the top three are then compared on their own for up to 2.5 seconds, mostly while you think. A move outside those three is compared with the best one the same way, unless it's clearly worse. Moves within 0.15 of a pawn of the best count as level. Generous marking also accepts moves within 0.3. The thresholds are at the top of `src/game.ts`.
- **Practising an opening:** until the chosen opening is reached, the right moves are the ones that lead to it, in any known move order, and the opponent plays along. After that Stockfish takes over.
- **Opponent, best moves:** an even pick from Stockfish's top N, leaving out any more than 1.5 pawns worse than the best.
- **Opponent, commonest moves:** a pick from the N commonest replies, weighted by how often each is played. Positions too rare for the data use Stockfish instead.
- **Evaluation bar:** Stockfish's score, sized with Lichess's winning-chances formula. It updates on each of your turns, and after your moves once Stockfish is marking them.

## Spectacular mode

An optional 3D board in `src/spectacle/`, built with three.js and loaded only when it's switched on. Everything in it, including the pieces, creatures and music, is generated in code, so there are no asset files. The world depends on the first letter of the opening's ECO code (`worlds.ts`). Each kind of piece has its own signature move, five right moves in a row opens the Zone, and running out of lives opens a black hole. It lowers its own detail on slow machines, calms down when the device asks for reduced motion, and falls back to the classic board where WebGL isn't available.

## Data

Both files are generated and checked in, from CC0 sources:

- `src/data/openings.json`: names from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings). Rebuild with `yarn data:openings`.
- `src/data/popularity.json`: counted from 2.3 million non-bullet Lichess games from November 2026, average rating 1600 or more, first 12 moves each. The command to rebuild it is in `scripts/build-popularity.mjs`. It is bundled because Lichess's live opening explorer needs a login.

## Licence

GPL-3.0-or-later, because Stockfish and chessground are.

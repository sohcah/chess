# Chess openings practice

A browser game for practising chess openings. Play the right move each time; a wrong one costs a life and is taken back so you can try again.

## Run it

```sh
yarn install
yarn dev      # development
yarn build    # static site in dist/
yarn test
yarn deploy   # build, test and publish to Cloudflare Workers
```

`dist/` works on any static host. There is no server, account or API key, and settings are kept in the browser.

## How it decides

- **Right moves:** Stockfish 19 (lite, single-threaded) runs in the browser at depth 16, up to 1.5 seconds a search. Moves within 0.1 of a pawn of the best count as level. Generous marking also accepts moves within 0.3. The thresholds are at the top of `src/game.ts`.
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

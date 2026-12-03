# Typernator

A daily typing game for Reddit, built with [Devvit Web](https://developers.reddit.com/) and the Phaser starter. This checkout is the scaffold only: splash, expanded game view, and the starter server.

## Stack

- [Devvit](https://developers.reddit.com/) 0.15.6
- [Phaser](https://phaser.io/) 4
- [Vite](https://vite.dev/)
- [Hono](https://hono.dev/)
- TypeScript

Requires Node 24 or newer.

## Run it

Devvit playtest installs the app into a test subreddit. It does not run as a standalone local site.

1. Create the app on [developers.reddit.com/new](https://developers.reddit.com/new) with the name `typernator`, matching `devvit.json`. Skip this if that app already exists on your account.
2. Log in:

   ```bash
   npm run login
   ```

3. Start playtest. The first run creates `r/typernator_dev` when `dev.subreddit` is unset:

   ```bash
   npm run dev
   ```

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Playtest on Reddit. Rebuilds when files change. |
| `npm run build` | Build the client and server into `dist/`. |
| `npm run test:types` | Typecheck. |
| `npm run lint` | Lint `src/`. |
| `npm run deploy` | Typecheck, lint, and upload a private version. Does not publish. |
| `npm run login` | Log the Devvit CLI in through Reddit. |

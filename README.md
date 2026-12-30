# caroguelike

It's midnight in a snowy grocery store parking lot. You have an old front-wheel-drive Civic and a handbrake. Hit a light post and the run is over, and you have to explain it to your parents.

Based on [a post by brennan.computer](https://bsky.app/profile/brennan.computer/post/3n5voadqvjs25).

## Playing

| | Keyboard | Gamepad |
|---|---|---|
| Steer, gas, brake/reverse | WASD or arrows | Left stick, RT, LT |
| Handbrake | Space | A or RB |
| Call it an hour (after quota) | E | |
| Camera, sound, pause | C, M, Esc | |

Phones get on-screen buttons.

A night is six hours, about a minute each. Every hour has a points quota; miss it and you go home cold. Make it and you pick up one item, or two if you beat the quota by 50%. Every hour after the first also adds a condition, such as black ice, dead lamps or a plow, and they stack.

Sliding close to a light post multiplies your points. Touching one at more than about 3 mph ends the night. Nothing you can pick up changes that.

Then the kitchen: seven questions, 16 seconds each. Your parents can see the evidence and they remember what you've said. How it goes decides the rule you start the next night with.

## Developing

```sh
npm install
npm run dev
npm test
```

Add `?seed=5` to the URL to replay a lot, or `?debug` to get a `game` object in the console.

| File | |
|---|---|
| `src/physics.ts` | Two-axle car model with a friction circle per axle |
| `src/sim.ts` | The lot, collisions, scoring and hours. No rendering |
| `src/content.ts` | Items, conditions, quotas and punishments |
| `src/parents.ts` | The kitchen: questions, lies and what contradicts them |
| `src/render.ts`, `src/models.ts` | three.js scene; tire tracks are painted into a GPU texture |
| `src/main.ts` | Screens, HUD and game loop |

## Deploying to Cloudflare

The game is static files served by an assets-only Worker. The address is set under `routes` in `wrangler.jsonc`.

```sh
npx wrangler login
npm run deploy
```

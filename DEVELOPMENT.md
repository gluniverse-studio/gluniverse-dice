# Foundry development

## Testing in Foundry

Foundry v14 app: `~/foundryvtt`. User data: `~/.local/share/FoundryVTT` (`Data/modules/`).
Link `dist/` as `Data/modules/gluniverse-dice`. Anything that renders, uses sockets or touches
the UI can only be confirmed in a running Foundry: say so rather than claiming it works.

## Where things are

- Throw flow: `throw/ThrowPipeline.js` → `rendering/DiceBox.js` → `engine/ThrowEngine.js`
  (simulate in the worker, then replay buffers, `swapDiceFace` forces Foundry's result).
- Physics workers: `web-workers/PhysicsWorker.js` (cannon-es, legacy scale ×3125 internally),
  `web-workers/RapierPhysicsWorker.js` + `web-workers/rapier/` (meters). Engine choice:
  `glu/PhysicsEngine.js`, world setting `gluniverse-dice.physicsEngine`.
- Interactive throws and persistent dice: `interaction/`; docs in
  `docs/src/content/docs/api/interactive-throws.md`.
- Scene units: meters, +Y up, desk at y = 0 (`engine/SceneConstants.js`).

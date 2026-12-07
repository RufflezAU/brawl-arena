# Quality-of-life plan for Brawl Arena

## Implemented
- Respawn hover: after a KO the fighter reappears at the spawn point, stays shielded (invulnerable ghost) for espawnHoverTicks (2s) before gravity drops them. Tunable in src/sim/data/tuning.js.
- Match-start local player ping: a pulsing ring is drawn around your fighter for the first ~5s of a fight so you can pick yourself out of a scramble.

## Suggested next (Smash-style QoL)
- Respawn platform visual: draw a small platform under the hovering fighter and fade it out on drop.
- Stock/respawn counter: show remaining stocks and a respawn timer above eliminated players.
- Self-indicator arrow: keep a subtle arrow above your fighter beyond the opening ping, especially in XL arenas.
- Camera framing: at fight start, briefly frame all fighters then settle on the local player.
- Input buffering feedback: small cue when a buffered jump/attack is queued.
- Practice mode helpers: hitbox/hurtbox toggles, frame-step, and respawn reset shortcut.
- Accessibility: color-blind marker shapes already exist; add high-contrast outlines and larger HUD scale option.
- Online: show ping and a "you are P#" reminder in the HUD; spectating camera follows the player you control.

## Notes
- src/sim/snapshot.js now serializes inal2/inal2Shown, fixing restore/replay determinism.

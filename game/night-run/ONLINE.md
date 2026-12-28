# Night Run — online races and records

A separate authenticated WebSocket relay used by the existing Telegram iframe. No additional paid service. The relay is in-memory (room codes are private and temporary; a restart/disconnect ends a live room), and records are saved in a dedicated `night_run_records_v1` table. It reuses `NIGHTRUN_DATABASE_URL` or existing `S27_DATABASE_URL` if set, without reading payment data; otherwise a separate SQLite file adjacent to DB_PATH (or NIGHTRUN_DB_PATH) is used. On ephemeral hosting SQLite can disappear on restart: set an already-approved persistent database URL for durable scores. A configured DB failure is reported rather than silently switching stores.

Only the official shop origin and server-verified Telegram initData may connect. A room has exactly two distinct accounts and a private random invitation code; no raw Telegram user ID, name or username is sent to another player. Stable anonymous racer names (set a stable NIGHTRUN_ID_KEY secret to retain identity across Telegram bot token rotations) and an own-score marker identify rankings. There is a per-account request limit, bounded relay payload and connection count. Client simulation progress is validated for monotonic time/distance and plausible speed; **a casual leaderboard, not tamper-proof competitive verification** (not for prizes).

## Client integration

`import {NightRunOnline, hasTelegramAuth, leaderboard} from './online.js';`

`const online = new NightRunOnline({onEvent: event => { ... }});`
- `await online.create(track)`, `await online.join(code)`, `await online.solo(track)`: authenticate, receive room state, reject cleanly within 8 seconds. Solo auto-starts as soon as server connects. Numbered tracks 0=2400m, 1=4200m, 2=endless. Local solo can run without Telegram by not using transport.
- `online.start()`: host only, returns boolean if sent; requires another player.
- `online.update(race)`: call each simulation tick, internally throttled to 8 per second. Reads id, d, x, speed, time, done. Skip after finish.
- `online.finish(race)`: call when race.done is escape/caught; sends final result once. Keep socket alive to receive peer results/ranking. Call `online.close()` on leaving/restarting; cancels old callbacks.
- Events: `room` ({code,track,role,id,players,phase}); `start` ({track,startAt,serverNow,delayMs}); `peer` ({player:{id,name,role,d,x,speed,time,done}}); `result` ({players:[states],winner:id or null}); `ranked` / `ranking-error`; `error` ({code,message}); `closed` ({reason}). Rendering peer ghost and common countdown belongs to game UI; use `delayMs` for relative start and do not pause multiplayer simulation if trying to compare elapsed time.
- `await leaderboard(track)` returns {track,metric:'time'|'distance',entries:[{rank,name,distance,time,you}]}. Finite tracks rank successful finishes by lowest elapsed seconds; endless ranks highest distance. Only personal best per track is retained. Network failure produces a visible error; no fake entries or fallback pretending a ranking is online.

Tests: `python -B -m unittest discover -s tests -p test_night_run_online.py -v`. The real aiohttp WebSocket and leaderboard were exercised with synthetic users and isolated in-memory SQLite (not real Telegram accounts or production storage). The client mock exercised parent auth, room/start, peer snapshot, finish/cancel, score response. Browser/mobile and live Render deployment must be verified before claiming online is live.

# Star Wars Saga

Unofficial fan-made arcade game. Episode IV: A New Hope is fully playable across three acts, with a saga hub for Episodes I–IX, Free Play after the campaign, and 4-character co-op rooms.

This is a personal fan project and is not affiliated with Lucasfilm or Disney.

## Play locally

```bash
npm install
npm run build
npm start
```

Open `http://127.0.0.1:3000`.

Solo play works even if the WebSocket server is unavailable. Co-op needs the Node server (`npm start` or `npm run dev`).

## Controls

Desktop: WASD / arrows to move, mouse aim, click or Space to fire, Q/W/E/R abilities, 1–4 or Tab to swap, M to mute.

Mobile: left virtual stick, right ability buttons, tap portraits to swap. Trench Run uses touch steering plus Fire and Torpedo.

## Co-op

Host a room to get a 4-character code. Friends join with that code on phone or desktop.

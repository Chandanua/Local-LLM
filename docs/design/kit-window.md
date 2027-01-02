# Kit on the desktop: how it is built (part 4, settled 2 January)

Built and wired in (2 January): the engine `frontend/src/kit/kit.js`, his page `frontend/kit.html` + `src/kit/window.js`, his window `desktop/src/lib/kit.mjs`, the sums `kitworld.mjs`, the helper `kitwatch.mjs`, the preload `desktop/src/kit-preload.cjs`, the settings tab "Kit", the tray entries.
Tests: `backend/test/look/kit.test.js` (18, his rules) and `node eval/page/kit.mjs --exe <Jarvis.exe> --still 600` in `backend` (15 checks in the real app, with a made-up mouse).
Numbers (app from source, screen locked): 0.5 to 0.9% processor sitting, 1.5 to 1.6% running, carried within 8.8 ms (95 of 100), Stay 0 px in 20 s, 100 of 100 beside him and 20 of 20 on him by the flag of his window.
Packed app on the unlocked screen (2 January): 15 of 15. Windows itself says 100 of 100 places beside him belong to the app behind and 20 of 20 on him are his; Stay 0 px in 600 s; 0.7% processor sitting, 1.5% running; carried within 8.9 ms.

1. One engine for the settings tab (small live Kit) and the desktop window.
2. Window page = second vite entry (`build.rollupOptions.input`), served in its own session partition `kit` (pattern `installKeySession`), only `kit.html` and `/assets/*`, no `/api/`, strict CSP, permissions denied, every other request cancelled: no token.
3. Window of size `boxOf(size)`: transparent, no frame, focusable false, skipTaskbar, always on top, no shadow, `backgroundThrottling: false`, sandbox. The engine runs in the page and sends its place; main checks the numbers and calls `setBounds`. Bubble as HTML above his head.
4. Clicks beside him: main polls `screen.getCursorScreenPoint()` (16 ms near, 50 ms far, 8 ms held, 500 ms hidden); the page says "over" only on a change; main switches `setIgnoreMouseEvents`. No mouse hook, no `setShape`.
5. Drag: while held main moves the window by the cursor every 8 ms and sends the cursor to the engine; place messages are ignored then.
6. Preload `window.kit`: `ready, place, over, hold, stays, menu, click, on(what, f)` with set/world/mouse/tell/mood/shown/enter; main accepts only its own window. Right-click menu: Stay here / Follow my mouse / Run around freely, Sit, Sleep, Jump, Bigger, Smaller (0.15 steps, 0.6 to 2), Hide, All settings. The tray gets Show Kit and a way to call him.
7. The helper runs only while Kit is on. Full screen or locked PC = hidden, engine stopped.
8. The pages send listening / working / question (`desktop:kit-state`); question before listening before work. Bubbles “I have a question”, “Done”, “That did not work”. A click on him opens the window when a question waits.
9. New look keys in backend and page: `kit` (true), `does` (Roam, Follow, Stay), `kitSize` (0.6 to 2). Motion Off = Stay. Backend tells main about a change over the capture stream (event `kit`); a change from his menu is used at once, then saved with PUT. His Stay place is kept in userData `kit.json`, checked with `cleanPlace`.
10. His world = the work area of the screen he is on; in Follow he changes screen after 1 s. Kit off = window, helper and timers gone.
11. Later: orders by chat or voice, dropping a file on him, a list of apps to hide in, a hotkey.
12. Gates: 100 of 100 clicks beside him reach the app behind; Stay 0 px drift in 10 minutes; drag delay under 25 ms (95%); processor at most 2% sitting, 5% running; not on NVIDIA; never the keyboard focus. Tests without sound; the real mouse only on an unlocked, unused PC.

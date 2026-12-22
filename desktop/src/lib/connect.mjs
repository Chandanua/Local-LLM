// MASTER I 1B.9: connecting and removing a service. There is no Electron in here, so every step can be tested; main.mjs brings the window, the clipboard
// and the line to the backend. The page can only ask for the key window. Which service it is and where the key goes is shown there, and he decides there.
import { SERVICES, isService } from './services.mjs';

// store: keys.mjs. door: keydoor.mjs. tell(body) -> true when the backend has it. openWindow({ onClosed }) -> close(). clipboard: Electron's.
export function createConnector({ store, door, tell, openWindow, clipboard, log = () => {} }) {
  let open = null; // { plan, busy, end(result) } while the key window is there

  // what the backend may know: never a key
  const announce = (gone = []) => tell({
    ...door.address(), gone,
    services: store.list().map(({ id, provider, name, base, last4 }) => ({ id, provider, name, host: new URL(base).host, last4 })),
  });

  return {
    announce,

    // The page: { provider, address, name }. Resolves when the window is gone again -> { ok: true, id } | { ok: false, error } | { ok: false, closed: true }
    connect(request) {
      const plan = store.plan(request && typeof request === 'object' ? request : {});
      if (plan.error) return Promise.resolve({ ok: false, error: plan.error });
      open?.end({ ok: false, closed: true }); // one window at a time: the newest question counts
      return new Promise((resolve) => {
        let close = () => {};
        const mine = { plan, busy: false, end(result) { if (open !== mine) return; open = null; close(); resolve(result); } };
        open = mine;
        close = openWindow({ onClosed: () => mine.end({ ok: false, closed: true }) });
      });
    },

    // for the key window: what it shows, the page where he makes a key, the key itself
    info: () => (open ? { name: open.plan.name, host: new URL(open.plan.base).host, known: isService(open.plan.provider), local: open.plan.local } : null),
    keyPage: () => (open && isService(open.plan.provider) ? SERVICES[open.plan.provider].keys : null),
    async save(key) {
      const mine = open;
      if (!mine || mine.busy) return { error: 'This window waits for nothing any more. Close it and try again.' };
      mine.busy = true;
      try {
        const { service, error } = await store.add(mine.plan, key);
        if (error) return { error };
        const text = String(key ?? '').trim();
        if (text && clipboard.readText().trim() === text) clipboard.clear();
        const told = await announce();
        mine.end({ ok: true, id: service.id, ...(told ? {} : { error: 'The key is kept, but Jarvis does not answer right now. Start Jarvis again.' }) });
        return { ok: true };
      } catch (err) {
        log(`connect: ${err?.code ?? err?.name ?? 'error'}`); // never the message: nobody knows what is in it
        return { error: 'The key could not be kept: Windows did not let Jarvis encrypt or save it.' };
      } finally { mine.busy = false; }
    },

    // One click. The door knows it at once, so not even a job that is running can use the key any more.
    async remove(id) {
      try { if (!store.remove(id)) return { ok: false, error: 'This service is not connected any more.' }; } catch (err) {
        log(`remove: ${err?.code ?? err?.name ?? 'error'}`);
        return { ok: false, error: 'The key could not be removed: Windows did not let Jarvis change the file.' };
      }
      await announce([id]);
      return { ok: true };
    },
  };
}

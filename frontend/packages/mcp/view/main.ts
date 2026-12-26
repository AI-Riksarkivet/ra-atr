import { mount } from 'svelte';
import { Chat } from './chat.svelte.ts';
import Reader from './Reader.svelte';
import { Session } from './session.svelte.ts';
import { Steering } from './steering.ts';
import { Telling } from './telling.ts';
import './view.css';

// The app is this one file: a worker's script would be asked for in vain, wherever the chat shows it. Without workers the
// pictures are decoded at once on the page's own thread, not only after that has failed.
Reflect.deleteProperty(globalThis, 'Worker');

const chat = new Chat();
const telling = new Telling((content) => chat.tell(content));
const session = new Session(chat, telling);
const steering = new Steering(chat, session);
mount(Reader, { target: document.body, props: { chat, session, telling, steering } });
await chat.connect({
	asked: (args) => session.asked(args),
	answered: (result) => session.answered(result),
	cancelled: () => session.cancelled(),
	closed: () => steering.stop(),
});

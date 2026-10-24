/**
 * Transition layer: runs in OBS as a browser source on top of every scene (transparent when idle).
 * When the app sends `transition.play`, it plays the animation; the app cuts OBS while it covers
 * the screen.
 */
import { CLIENT_ROLES } from '@project-esports/shared';
import { connect } from './connection.js';
import { STAGE_W, TransitionPlayer } from './engine/index.js';

const stage = document.getElementById('stage')!;
const player = new TransitionPlayer(stage);

// The browser source should be 1920×1080, but scale correctly if it isn't.
const fit = () => {
  stage.style.transform = `scale(${window.innerWidth / STAGE_W})`;
};
fit();
window.addEventListener('resize', fit);

let lastPlayId = -1;

connect(CLIENT_ROLES.transitionLayer, {
  onMessage(msg) {
    if (msg.type !== 'event' || msg.name !== 'transition.play') return;
    if (msg.data.playId === lastPlayId) return;
    lastPlayId = msg.data.playId;
    void player.play(msg.data.def, msg.data.theme);
  },
});

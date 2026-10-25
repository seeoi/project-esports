/**
 * Graphics layer: runs in OBS as a browser source on top of every scene (transparent when idle).
 * The app sends `graphic.play` with `act: 'in'` to bring a graphic up and `act: 'out'` to send it
 * away; the same engine that plays transitions draws it, and the app has already worked out what
 * every `$token` in the design means, so this page knows nothing about schools or players.
 */
import { CLIENT_ROLES, graphicTokens } from '@project-esports/shared';
import { connect } from './connection.js';
import { preloadImages, STAGE_W, TransitionPlayer } from './engine/index.js';

const stage = document.getElementById('stage')!;
const player = new TransitionPlayer(stage);

// The browser source should be 1920×1080, but scale correctly if it isn't.
const fit = () => {
  stage.style.transform = `scale(${window.innerWidth / STAGE_W})`;
};
fit();
window.addEventListener('resize', fit);

let lastPlayId = -1;

connect(CLIENT_ROLES.graphicsLayer, {
  // Warm up the photos and logos a design uses, so the first graphic doesn't show them late.
  onSnapshot: (state) =>
    preloadImages(
      state.graphics.library,
      state.transitions.theme,
      '',
      graphicTokens(state.people, state.score, state.graphics.context, state.transitions.theme),
    ),
  onMessage(msg) {
    if (msg.type !== 'event' || msg.name !== 'graphic.play') return;
    if (msg.data.playId === lastPlayId) return;
    lastPlayId = msg.data.playId;
    const { act, def, theme, tokens } = msg.data;
    player.tokens = tokens;
    if (act === 'out') void player.reverse();
    else void player.play(def, theme, { hold: true });
  },
});

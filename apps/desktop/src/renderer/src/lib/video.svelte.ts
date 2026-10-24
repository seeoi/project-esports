import type { VideoSlot } from '@project-esports/shared';
import type { VideoFrameMessage } from '../../../preload/api.js';

/**
 * Draws NDI frames with WebGL (GPU upload + scaling). Only the newest frame is drawn; after drawing,
 * the main process is told it can send the next one (backpressure).
 */
class GlView {
  #gl: WebGLRenderingContext;
  #texW = 0;
  #texH = 0;
  #sxLoc: WebGLUniformLocation | null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: false, alpha: false });
    if (!gl) throw new Error('WebGL not available');
    this.#gl = gl;
    const vs =
      'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)/2.,(1.-p.y)/2.);gl_Position=vec4(p,0,1);}';
    const fs =
      'precision mediump float;varying vec2 uv;uniform sampler2D t;uniform float sx;void main(){gl_FragColor=vec4(texture2D(t,vec2(uv.x*sx,uv.y)).rgb,1);}';
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.#sxLoc = gl.getUniformLocation(prog, 'sx');
  }

  draw(f: VideoFrameMessage): void {
    const gl = this.#gl;
    const c = this.canvas;
    // Canvas only as big as it is on screen; the GPU scales the video.
    const cw = Math.round(c.clientWidth * devicePixelRatio);
    const ch = Math.round(c.clientHeight * devicePixelRatio);
    if (cw && ch && (c.width !== cw || c.height !== ch)) {
      c.width = cw;
      c.height = ch;
      gl.viewport(0, 0, cw, ch);
    }
    // Rows may be padded: upload the padded width and crop it in the shader.
    const rowPx = f.stride / 4;
    const px = new Uint8Array(f.data.buffer, f.data.byteOffset, f.stride * f.height);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (this.#texW !== rowPx || this.#texH !== f.height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, rowPx, f.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      this.#texW = rowPx;
      this.#texH = f.height;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, rowPx, f.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.uniform1f(this.#sxLoc, f.width / rowPx);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  clear(): void {
    this.#gl.clearColor(0, 0, 0, 1);
    this.#gl.clear(this.#gl.COLOR_BUFFER_BIT);
  }
}

// Plain Maps on purpose: they change up to 60×/s per monitor and must not trigger UI updates.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const views = new Map<VideoSlot, GlView>();
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const latest = new Map<VideoSlot, VideoFrameMessage>();
const drawn: Record<VideoSlot, number> = { preview: 0, program: 0 };
export const shownFps: Record<VideoSlot, number> = $state({ preview: 0, program: 0 });
let started = false;

function startLoop(): void {
  if (started) return;
  started = true;
  window.api.onFrame((f) => latest.set(f.slot, f));
  const tick = () => {
    for (const [slot, f] of latest) {
      latest.delete(slot);
      const view = views.get(slot);
      if (view) {
        view.draw(f);
        drawn[slot]++;
      }
      window.api.ackFrame(slot); // ready for the next frame
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setInterval(() => {
    shownFps.preview = drawn.preview;
    shownFps.program = drawn.program;
    drawn.preview = drawn.program = 0;
  }, 1000);
}

/** Svelte action: `<canvas use:videoView={'program'}>` */
export function videoView(canvas: HTMLCanvasElement, slot: VideoSlot) {
  startLoop();
  const view = new GlView(canvas);
  view.clear();
  views.set(slot, view);
  return {
    destroy() {
      if (views.get(slot) === view) views.delete(slot);
    },
  };
}

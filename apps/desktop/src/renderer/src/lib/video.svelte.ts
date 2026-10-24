import type { VideoSlot } from '@project-esports/shared';
import { VIDEO_PORT_TAG, type VideoFrameMessage, type VideoPortMessage } from '../../../preload/api.js';

const FOURCC_UYVY = 0x59565955; // 'U','Y','V','Y'

const VS = `attribute vec2 p;varying vec2 uv;
void main(){uv=vec2((p.x+1.)/2.,(1.-p.y)/2.);gl_Position=vec4(p,0,1);}`;

/** Draw an RGBA texture to the screen, cropping padded rows (sx). */
const FS_DRAW = `precision mediump float;varying vec2 uv;uniform sampler2D t;uniform float sx;
void main(){gl_FragColor=vec4(texture2D(t,vec2(uv.x*sx,uv.y)).rgb,1.);}`;

/**
 * UYVY → RGB at native size (BT.709, limited range). One texel holds two pixels: U Y0 V Y1.
 * Rendered into an offscreen texture, then scaled to the screen with smooth filtering.
 */
const FS_UYVY = `precision highp float;uniform sampler2D t;uniform vec2 size;uniform float texW;
void main(){
  float px=floor(gl_FragCoord.x);
  float row=(floor(gl_FragCoord.y)+.5)/size.y;
  vec4 m=texture2D(t,vec2((floor(px/2.)+.5)/texW,row));
  float y=(mod(px,2.)<.5?m.g:m.a);
  y=(y-.0627)*1.1644;
  float u=(m.r-.502)*1.1384;float v=(m.b-.502)*1.1384;
  gl_FragColor=vec4(y+1.5748*v,y-.1873*u-.4681*v,y+1.8556*u,1.);
}`;

class GlView {
  #gl: WebGLRenderingContext;
  #draw: WebGLProgram;
  #uyvy: WebGLProgram;
  #src: WebGLTexture;
  #rgb: WebGLTexture;
  #fbo: WebGLFramebuffer;
  #srcW = 0;
  #srcH = 0;
  #srcUyvy = false;
  #rgbW = 0;
  #rgbH = 0;
  /** Texture to show and how much of its width is real picture. */
  #show: { tex: WebGLTexture; sx: number } | null = null;
  dirty = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL not available');
    this.#gl = gl;
    this.#draw = this.#program(FS_DRAW);
    this.#uyvy = this.#program(FS_UYVY);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.#src = this.#texture(gl.NEAREST);
    this.#rgb = this.#texture(gl.LINEAR);
    this.#fbo = gl.createFramebuffer()!;
  }

  /** Upload a frame to the GPU (and convert it). Drawing to the screen happens on the next display frame. */
  upload(f: VideoFrameMessage): void {
    const gl = this.#gl;
    const isUyvy = f.fourcc === FOURCC_UYVY;
    const texW = f.stride / 4; // RGBA texels per row (UYVY: 1 texel = 2 pixels)
    const px = new Uint8Array(f.data.buffer, f.data.byteOffset, f.stride * f.height);

    gl.bindTexture(gl.TEXTURE_2D, this.#src);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (this.#srcW !== texW || this.#srcH !== f.height || this.#srcUyvy !== isUyvy) {
      // UYVY texels hold two pixels each: never blend them (NEAREST). RGBA can be scaled smoothly.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isUyvy ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, isUyvy ? gl.NEAREST : gl.LINEAR);
      this.#srcUyvy = isUyvy;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, texW, f.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      this.#srcW = texW;
      this.#srcH = f.height;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, texW, f.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }

    if (!isUyvy) {
      this.#show = { tex: this.#src, sx: f.width / texW };
    } else {
      this.#convert(f.width, f.height, texW);
      this.#show = { tex: this.#rgb, sx: 1 };
    }
    this.dirty = true;
  }

  /** Scale the latest picture to the canvas. */
  present(): void {
    if (!this.#show) return;
    const gl = this.#gl;
    const c = this.canvas;
    const cw = Math.round(c.clientWidth * devicePixelRatio);
    const ch = Math.round(c.clientHeight * devicePixelRatio);
    if (cw && ch && (c.width !== cw || c.height !== ch)) {
      c.width = cw;
      c.height = ch;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, c.width, c.height);
    gl.useProgram(this.#draw);
    this.#attrib(this.#draw);
    gl.bindTexture(gl.TEXTURE_2D, this.#show.tex);
    gl.uniform1f(gl.getUniformLocation(this.#draw, 'sx'), this.#show.sx);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.dirty = false;
  }

  clear(): void {
    this.#gl.clearColor(0, 0, 0, 1);
    this.#gl.clear(this.#gl.COLOR_BUFFER_BIT);
  }

  #convert(w: number, h: number, texW: number): void {
    const gl = this.#gl;
    if (this.#rgbW !== w || this.#rgbH !== h) {
      gl.bindTexture(gl.TEXTURE_2D, this.#rgb);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#rgb, 0);
      this.#rgbW = w;
      this.#rgbH = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.#uyvy);
    this.#attrib(this.#uyvy);
    gl.bindTexture(gl.TEXTURE_2D, this.#src);
    gl.uniform2f(gl.getUniformLocation(this.#uyvy, 'size'), w, h);
    gl.uniform1f(gl.getUniformLocation(this.#uyvy, 'texW'), texW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  #program(fs: string): WebGLProgram {
    const gl = this.#gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    return p;
  }

  #attrib(p: WebGLProgram): void {
    const gl = this.#gl;
    const loc = gl.getAttribLocation(p, 'p');
    if (loc < 0) return;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  #texture(filter: number): WebGLTexture {
    const gl = this.#gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return t;
  }
}

// Plain Maps on purpose: they change up to 60×/s per monitor and must not trigger UI updates.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const views = new Map<VideoSlot, GlView>();
const drawn: Record<VideoSlot, number> = { preview: 0, program: 0 };
export const shownFps: Record<VideoSlot, number> = $state({ preview: 0, program: 0 });
/** False when this PC can't draw video with the GPU (old driver or acceleration turned off). */
export const videoSupport = $state({ webgl: true });
let port: MessagePort | null = null;
let started = false;

function onFrame(f: VideoFrameMessage): void {
  try {
    views.get(f.slot)?.upload(f);
  } finally {
    // Ready for the next frame right away: the next one travels while this one waits for the screen.
    port?.postMessage({ type: 'ack', slot: f.slot } satisfies VideoPortMessage);
  }
}

function startLoop(): void {
  if (started) return;
  started = true;

  // The preload hands us a direct channel to the video worker (again after every reload/restart).
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data !== VIDEO_PORT_TAG || !e.ports[0]) return;
    port?.close();
    port = e.ports[0];
    port.onmessage = (m: MessageEvent<VideoFrameMessage>) => onFrame(m.data);
  });

  const tick = () => {
    for (const [slot, view] of views) {
      if (!view.dirty) continue;
      view.present();
      drawn[slot]++;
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

// Listen as early as possible so the port is never missed.
startLoop();

/** Svelte action: `<canvas use:videoView={'program'}>` */
export function videoView(canvas: HTMLCanvasElement, slot: VideoSlot) {
  let view: GlView;
  try {
    view = new GlView(canvas);
  } catch (err) {
    console.warn('video monitors disabled:', err);
    videoSupport.webgl = false;
    return {};
  }
  view.clear();
  views.set(slot, view);
  return {
    destroy() {
      if (views.get(slot) === view) views.delete(slot);
    },
  };
}

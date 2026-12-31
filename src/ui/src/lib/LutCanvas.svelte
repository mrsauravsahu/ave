<script lang="ts">
  import { onMount, onDestroy, untrack } from 'svelte'

  interface Props {
    videoEl: HTMLVideoElement
    lutSize: number
    lutData: Float32Array
    /** Band ratio to centre-crop the source to, matching the render. Null = no crop. */
    aspect?: number | null
    /**
     * Squeeze the source into `aspect` instead of centre-cropping it, matching a
     * stretched clip in the render.
     */
    stretch?: boolean
    /**
     * The source's own crop, as fractions of its frame. It is taken first, and
     * the band framing above is measured on what is left, as in the render.
     */
    sourceCrop?: { x: number; y: number; width: number; height: number } | null
    /**
     * Where the `aspect` crop box sits, -1..1 of the slack on each axis, as the
     * clip's crop filter asks (0 = centred). Ignored by a stretch.
     */
    offset?: { x: number; y: number } | null
    /**
     * Reports whether the graded canvas is actually drawing. The editor hides the
     * real <video> while this component is mounted, so it has to know when the
     * WebGL2 context never came up (common on Android WebViews) and put the plain
     * video back instead of leaving a blank frame.
     */
    onstatus?: (ok: boolean) => void
  }

  let {
    videoEl,
    lutSize,
    lutData,
    aspect = null,
    stretch = false,
    sourceCrop = null,
    offset = null,
    onstatus,
  }: Props = $props()

  let canvas: HTMLCanvasElement
  /** Set once the GL context is up: puts a new cube on the GPU and repaints. */
  let showLut = $state<((size: number, data: Float32Array) => void) | null>(null)
  // A slider being dragged sends a new cube many times a second, so the texture
  // is replaced in place rather than the component being rebuilt for each one.
  $effect(() => {
    const size = lutSize,
      data = lutData
    if (showLut) untrack(() => showLut!(size, data))
  })
  let rafId: number
  let rvfc = false
  function cancelFrame() {
    if (rvfc) videoEl.cancelVideoFrameCallback(rafId)
    else cancelAnimationFrame(rafId)
  }

  const VS = `#version 300 es
in vec2 aPos;
uniform vec2 uScale;
uniform vec2 uOff;
out vec2 vTexCoord;
void main() {
  vTexCoord   = aPos * 0.5 + 0.5;
  vTexCoord.y = 1.0 - vTexCoord.y;
  // Which part of the uploaded frame is shown (the crop and band framing).
  vTexCoord   = uOff + vTexCoord * uScale;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

  const FS = `#version 300 es
precision highp float;
uniform sampler2D uVideo;
uniform highp sampler3D uLut;
uniform float uLutSize;
in vec2 vTexCoord;
out vec4 fragColor;
void main() {
  vec3 color  = texture(uVideo, vTexCoord).rgb;
  float scale  = (uLutSize - 1.0) / uLutSize;
  float offset = 0.5 / uLutSize;
  fragColor = vec4(texture(uLut, color * scale + offset).rgb, 1.0);
}`

  function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader compile error')
    return s
  }

  onMount(() => {
    // Intermediate 2D canvas: drawing video here first then uploading to WebGL
    // is more reliable than uploading video directly (avoids silent cross-context taint errors).
    // The editor swaps the <video>'s src between sources (e.g. a 4K screencast
    // and a 1080p webcam) without remounting this component, so the framing is
    // recomputed whenever the source's size changes. Framing it once at mount
    // drew a 1080p source into the top-left quarter of a 4K-sized canvas.
    const tmp = document.createElement('canvas')
    const tmpCtx = tmp.getContext('2d')!
    let srcW = 0,
      srcH = 0
    let outW = 0,
      outH = 0
    let sx = 0,
      sy = 0,
      sw = 0,
      sh = 0

    // Frame the source for the canvas, matching how the render frames a clip:
    //   crop    — take the centre box of the source at the band ratio;
    //   stretch — take the whole source and squeeze it into a box of that ratio;
    //   neither — the whole source, shaped as it comes.
    function frameSource(fullW: number, fullH: number) {
      srcW = fullW
      srcH = fullH
      // The source's own crop first: from here on its box is the picture.
      const cx = Math.round((sourceCrop?.x ?? 0) * fullW)
      const cy = Math.round((sourceCrop?.y ?? 0) * fullH)
      const w = Math.max(1, Math.round((sourceCrop?.width ?? 1) * fullW))
      const h = Math.max(1, Math.round((sourceCrop?.height ?? 1) * fullH))
      outW = w
      outH = h
      sx = cx
      sy = cy
      sw = w
      sh = h
      if (aspect && w && h && Math.abs(w / h - aspect) > 0.001) {
        const boxW = w / h > aspect ? Math.round(h * aspect) : w
        const boxH = w / h > aspect ? h : Math.round(w / aspect)
        outW = boxW
        outH = boxH
        if (!stretch) {
          // Centred, then slid over the slack by the clip's crop offsets, which
          // is how cropBox in src/server/routes/editor.js places the same box.
          const slide = (full: number, box: number, o: number | undefined) => {
            const slack = Math.max(0, full - box)
            const mid = slack / 2
            return Math.max(0, Math.min(slack, Math.round(mid + Math.max(-1, Math.min(1, o || 0)) * mid)))
          }
          sx = cx + slide(w, boxW, offset?.x)
          sy = cy + slide(h, boxH, offset?.y)
          sw = boxW
          sh = boxH
        }
      }
      tmp.width = outW
      tmp.height = outH
      // Resizing the drawing buffer keeps the WebGL context and its resources;
      // only the viewport has to follow.
      canvas.width = outW
      canvas.height = outH
    }
    frameSource(videoEl.videoWidth || 1280, videoEl.videoHeight || 720)

    const gl = canvas.getContext('webgl2')
    if (!gl) {
      console.warn('LutCanvas: WebGL2 not available')
      // No GL context: this component can never draw. Tell the editor so it can
      // un-hide the video rather than showing an empty frame.
      onstatus?.(false)
      return
    }

    const prog = gl.createProgram()!
    gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VS))
    gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(prog) ?? 'Program link error')
    gl.useProgram(prog)

    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    // LUT texture (3D). 16-bit float: an 8-bit table banded smooth skies once a
    // grade stretched it. RGBA16F is linearly filterable in plain WebGL2.
    const lutTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_3D, lutTex)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    const uLutSize = gl.getUniformLocation(prog, 'uLutSize')
    function uploadLut(size: number, data: Float32Array) {
      gl!.activeTexture(gl!.TEXTURE1)
      gl!.bindTexture(gl!.TEXTURE_3D, lutTex)
      gl!.texImage3D(gl!.TEXTURE_3D, 0, gl!.RGB16F, size, size, size, 0, gl!.RGB, gl!.FLOAT, data)
      gl!.uniform1f(uLutSize, size)
    }
    gl.uniform1i(gl.getUniformLocation(prog, 'uLut'), 1)

    // Video texture (2D)
    const vidTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, vidTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(gl.getUniformLocation(prog, 'uVideo'), 0)

    gl.viewport(0, 0, canvas.width, canvas.height)

    // The crop is done in the shader: the video goes to the GPU as it is and the
    // crop box becomes a UV scale and offset. If the browser refuses a direct
    // video upload, fall back to the old route through a 2D canvas (already
    // cropped), where the shader shows the whole texture.
    const uScale = gl.getUniformLocation(prog, 'uScale')
    const uOff = gl.getUniformLocation(prog, 'uOff')
    let direct = true
    function setCrop() {
      if (direct) (gl!.uniform2f(uScale, sw / srcW, sh / srcH), gl!.uniform2f(uOff, sx / srcW, sy / srcH))
      else (gl!.uniform2f(uScale, 1, 1), gl!.uniform2f(uOff, 0, 0))
    }
    setCrop()

    // Report "drawing" only once a real frame has gone to the screen, so the
    // editor does not hide the video before the canvas has something to show.
    let reported = false
    let failures = 0
    function draw() {
      if (videoEl.readyState < 2) return
      const w = videoEl.videoWidth,
        h = videoEl.videoHeight
      if (w && h && (w !== srcW || h !== srcH)) {
        frameSource(w, h)
        gl!.viewport(0, 0, canvas.width, canvas.height)
      }
      try {
        gl!.activeTexture(gl!.TEXTURE0)
        gl!.bindTexture(gl!.TEXTURE_2D, vidTex)
        if (direct) {
          try {
            // One copy per frame, straight from the decoder's frame to the GPU.
            // texImage2D every time: a video that is still reloading can leave a
            // first upload empty without an error, and texSubImage2D then fails
            // on every later frame, so the preview stays black.
            gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, videoEl)
          } catch (err) {
            console.warn('LutCanvas: direct video upload failed, using a 2D canvas', err)
            direct = false
          }
        }
        if (!direct) {
          // Paint video into a 2D canvas first, then upload that.
          tmpCtx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, outW, outH)
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, tmp)
        }
        setCrop()
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
        failures = 0
        if (!reported) {
          reported = true
          onstatus?.(true)
        }
      } catch (err) {
        console.error('LutCanvas draw:', err)
        // A one-off hiccup is normal (a frame not yet decodable); a run of them
        // means this device cannot grade at all, so hand the video back.
        if (++failures === 30 && !reported) onstatus?.(false)
      }
    }

    // Draw once per decoded video frame, not once per screen refresh: a 30 fps
    // clip on a 60 Hz screen used to copy every frame twice, and a frame landing
    // between two refreshes showed late. Where the browser has no per-frame
    // callback, fall back to the screen refresh.
    rvfc = 'requestVideoFrameCallback' in videoEl
    let stopped = false
    function tick() {
      if (stopped) return
      draw()
      schedule()
    }
    function schedule() {
      if (rvfc) rafId = videoEl.requestVideoFrameCallback(tick)
      else rafId = requestAnimationFrame(tick)
    }
    // A paused video presents no new frame, so paint on load and on seek too.
    const redraw = () => draw()
    videoEl.addEventListener('loadeddata', redraw)
    videoEl.addEventListener('seeked', redraw)
    // The effect above uploads the first cube as soon as this is set.
    uploadLut(lutSize, lutData)
    showLut = (size, data) => {
      uploadLut(size, data)
      draw()
    }
    schedule()
    draw()
    // The first upload of a paused video that has only just loaded can come out
    // empty, and no new frame follows to paint over it.
    const settle = [100, 300, 1000].map((ms) => setTimeout(draw, ms))

    return () => {
      settle.forEach(clearTimeout)
      showLut = null
      stopped = true
      cancelFrame()
      videoEl.removeEventListener('loadeddata', redraw)
      videoEl.removeEventListener('seeked', redraw)
      gl.deleteVertexArray(vao)
      gl.deleteTexture(lutTex)
      gl.deleteTexture(vidTex)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
    }
  })

  onDestroy(cancelFrame)
</script>

<canvas bind:this={canvas} class="block h-full w-full object-cover"></canvas>

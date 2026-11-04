import { useEffect, useRef, useState } from 'react';
import './interactive-bg.css';

// ─── Tunable Shader & Interaction Constants ─────────────────────────────────
export const GLOW_RADIUS = 0.09;       // ~9% of viewport height
export const GLOW_STRENGTH = 0.075;    // Peak added brightness under ~0.08
export const GLOW_DECAY = 0.5;         // Eases to zero in ~0.5s once pointer stops
export const RIPPLE_AMP = 0.008;       // Reduced by ~30%
export const RING_STRENGTH = 0.011;    // Reduced by ~50%

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = (a_position + 1.0) * 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_texA;
uniform sampler2D u_texB;
uniform float u_blendWeight;      // 0.35 to 0.65 (or 0.0 in single-stream mode)
uniform vec2 u_resolution;        // canvas width, height
uniform vec2 u_videoResolution;   // 1920, 1080
uniform vec2 u_pointer;           // pointer in [0, 1] UV space (exact cursor, no lag)
uniform float u_glowActive;       // 0 to 1 speed-driven intensity
uniform float u_glowRadius;       // ~0.09
uniform float u_glowStrength;     // ~0.075
uniform float u_rippleAmp;        // ~0.008
uniform float u_ringStrength;     // ~0.011
uniform vec2 u_parallax;          // shifted opposite cursor, up to ~0.012
uniform vec2 u_clickOrigin;       // click position
uniform float u_clickProgress;    // 0 to 1 (active when < 1.0)
uniform float u_ripplePhase;      // continuous ripple phase
uniform float u_debugMask;        // 1.0 to show attenuation mask in red, 0.0 otherwise
uniform vec2 u_maskCenter;        // real layout bounding center in UV space
uniform vec2 u_maskHalfSize;      // real layout bounding half size + padding in UV space

void main() {
  vec2 uv = v_uv;
  float screenAspect = u_resolution.x / u_resolution.y;
  float videoAspect = u_videoResolution.x / u_videoResolution.y;

  // 1. Cover-fit UV mapping
  vec2 coverScale = vec2(1.0);
  if (screenAspect > videoAspect) {
    coverScale = vec2(1.0, videoAspect / screenAspect);
  } else {
    coverScale = vec2(screenAspect / videoAspect, 1.0);
  }
  vec2 baseUV = (uv - 0.5) * coverScale + 0.5;

  // 2. Parallax scale & offset
  const float PARALLAX_SCALE = 1.06;
  baseUV = (baseUV - 0.5) / PARALLAX_SCALE + 0.5;
  baseUV += u_parallax;

  // 3. Pointer Lens & Ripple
  vec2 aspectVec = vec2(screenAspect, 1.0);
  vec2 toPointer = (uv - u_pointer) * aspectVec;
  float pointerDist = length(toPointer);
  float lensRadius = 0.12;

  vec2 lensDisplace = vec2(0.0);
  if (pointerDist < lensRadius && pointerDist > 0.0001 && u_glowActive > 0.001) {
    float normDist = pointerDist / lensRadius;
    float ripple = sin(normDist * 12.5 - u_ripplePhase * 4.0) * 0.5 + 0.5;
    float envelope = smoothstep(1.0, 0.0, normDist) * smoothstep(0.0, 0.25, normDist);
    float displaceAmt = envelope * (u_rippleAmp + 0.004 * ripple) * u_glowActive;
    vec2 dir = normalize(toPointer);
    lensDisplace = (dir / aspectVec) * displaceAmt;
  }

  // 4. Click / Tap Expanding Refraction Ring
  vec2 clickDisplace = vec2(0.0);
  if (u_clickProgress >= 0.0 && u_clickProgress < 1.0) {
    vec2 toClick = (uv - u_clickOrigin) * aspectVec;
    float clickDist = length(toClick);
    float ringRadius = u_clickProgress * 0.75;
    float ringWidth = 0.05 * (1.0 - u_clickProgress * 0.4);
    float distFromRing = abs(clickDist - ringRadius);
    if (distFromRing < ringWidth && clickDist > 0.001) {
      float ringShape = sin((distFromRing / ringWidth) * 3.14159265);
      float ringIntensity = (1.0 - u_clickProgress) * u_ringStrength;
      vec2 clickDir = normalize(toClick);
      clickDisplace = (clickDir / aspectVec) * (ringShape * ringIntensity);
    }
  }

  vec2 finalUV = baseUV + lensDisplace + clickDisplace;
  finalUV = clamp(finalUV, 0.001, 0.999);

  // 5. Sample Textures from Video A and Video B
  vec4 sampleA = texture(u_texA, finalUV);
  vec4 sampleB = texture(u_texB, finalUV);

  // 6. Anti-haze Stream Blend: Weighted average (82%) with restrained screen component (18%)
  vec3 avgStream = mix(sampleA.rgb, sampleB.rgb, 0.5);
  vec3 screenStream = 1.0 - (1.0 - sampleA.rgb) * (1.0 - sampleB.rgb);
  vec3 cleanBlend = mix(avgStream, screenStream, 0.18);
  vec3 videoColor = mix(sampleA.rgb, cleanBlend, u_blendWeight);

  // 7. Brightness, Contrast & Tone Mapping:
  // Lower exposure ~12% (0.88x), suppress noise floor, soft S-curve highlight rolloff
  vec3 exposed = videoColor * 0.88;
  vec3 contrastCurve = pow(max(vec3(0.0), exposed), vec3(1.12));
  videoColor = 1.0 - exp(-contrastCurve * 1.16);

  // 8. Cursor Glow: Multiplicative with video luma, nearly neutral tint (#e8ecf5)
  // Pure black is never lifted; peak added brightness stays under ~0.08
  if (u_glowActive > 0.001) {
    float falloff = smoothstep(u_glowRadius, 0.0, pointerDist);
    float luma = dot(videoColor, vec3(0.2126, 0.7152, 0.0722));
    float glow = u_glowStrength * falloff * (0.2 + 0.8 * luma) * min(1.0, luma * 12.0) * u_glowActive;
    vec3 neutralTint = vec3(0.91, 0.925, 0.96); // #e8ecf5
    videoColor += neutralTint * glow;
  }

  // 9. Dynamic Text Legibility Mask from real DOM layout bounding rect
  // Elliptical falloff around hero copy block, dims to ~30% brightness at center
  vec2 maskDiff = (uv - u_maskCenter) / max(vec2(0.001), u_maskHalfSize);
  float maskDist = length(maskDiff);
  float textDim = smoothstep(0.65, 1.55, maskDist);
  float textMask = mix(0.30, 1.0, textDim);

  // 10. Soft Edge Vignette
  vec2 vigCoord = (v_uv - 0.5) * vec2(screenAspect > 1.0 ? 1.0 : screenAspect, screenAspect > 1.0 ? 1.0 / screenAspect : 1.0);
  float vigDist = length(vigCoord);
  float vignette = smoothstep(0.72, 0.32, vigDist);

  // 11. Output Color with optional Red Debug Mask Overlay
  vec3 finalColor = videoColor * textMask * vignette;
  if (u_debugMask > 0.5) {
    float maskIntensity = 1.0 - textDim;
    finalColor = mix(finalColor, vec3(0.95, 0.12, 0.12), maskIntensity * 0.72);
  }
  outColor = vec4(finalColor, 1.0);
}
`;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('Shader compilation error: ' + info);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = createShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error('Program link error: ' + info);
  }
  return program;
}

export default function InteractiveHeroBackground() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const videoARef = useRef(null);
  const videoBRef = useRef(null);

  const [canvasReady, setCanvasReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mql.matches);
    const handler = (e) => setReducedMotion(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      console.warn('WebGL2 not available, falling back to plain video.');
      setFallbackMode(true);
      return;
    }

    let program;
    let vao;
    let positionBuffer;
    try {
      program = createProgram(gl, VERTEX_SHADER_SRC, FRAGMENT_SHADER_SRC);
    } catch (err) {
      console.warn('Shader creation failed:', err);
      setFallbackMode(true);
      return;
    }

    const positions = new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
      -1,  1,
       1, -1,
       1,  1,
    ]);

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const aPositionLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(aPositionLoc);
    gl.vertexAttribPointer(aPositionLoc, 2, gl.FLOAT, false, 0, 0);

    const uLocs = {
      texA: gl.getUniformLocation(program, 'u_texA'),
      texB: gl.getUniformLocation(program, 'u_texB'),
      blendWeight: gl.getUniformLocation(program, 'u_blendWeight'),
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      videoResolution: gl.getUniformLocation(program, 'u_videoResolution'),
      pointer: gl.getUniformLocation(program, 'u_pointer'),
      glowActive: gl.getUniformLocation(program, 'u_glowActive'),
      glowRadius: gl.getUniformLocation(program, 'u_glowRadius'),
      glowStrength: gl.getUniformLocation(program, 'u_glowStrength'),
      rippleAmp: gl.getUniformLocation(program, 'u_rippleAmp'),
      ringStrength: gl.getUniformLocation(program, 'u_ringStrength'),
      parallax: gl.getUniformLocation(program, 'u_parallax'),
      clickOrigin: gl.getUniformLocation(program, 'u_clickOrigin'),
      clickProgress: gl.getUniformLocation(program, 'u_clickProgress'),
      ripplePhase: gl.getUniformLocation(program, 'u_ripplePhase'),
      debugMask: gl.getUniformLocation(program, 'u_debugMask'),
      maskCenter: gl.getUniformLocation(program, 'u_maskCenter'),
      maskHalfSize: gl.getUniformLocation(program, 'u_maskHalfSize'),
    };

    function setupTexture(textureUnit) {
      const tex = gl.createTexture();
      gl.activeTexture(textureUnit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      return tex;
    }

    const texA = setupTexture(gl.TEXTURE0);
    const texB = setupTexture(gl.TEXTURE1);

    gl.useProgram(program);
    gl.uniform1i(uLocs.texA, 0);
    gl.uniform1i(uLocs.texB, 1);
    gl.uniform2f(uLocs.videoResolution, 1920, 1080);
    gl.uniform1f(uLocs.glowRadius, GLOW_RADIUS);
    gl.uniform1f(uLocs.glowStrength, GLOW_STRENGTH);
    gl.uniform1f(uLocs.rippleAmp, RIPPLE_AMP);
    gl.uniform1f(uLocs.ringStrength, RING_STRENGTH);
    gl.uniform1f(uLocs.debugMask, 0.0);

    function createVideo(startTimeFraction = 0) {
      const v = document.createElement('video');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';

      const sourceMp4 = document.createElement('source');
      sourceMp4.src = '/bg/bg.mp4';
      sourceMp4.type = 'video/mp4';
      v.appendChild(sourceMp4);

      const sourceWebm = document.createElement('source');
      sourceWebm.src = '/bg/bg.webm';
      sourceWebm.type = 'video/webm';
      v.appendChild(sourceWebm);

      if (startTimeFraction > 0) {
        const setStart = () => {
          if (v.duration && v.duration > 0) {
            v.currentTime = v.duration * startTimeFraction;
          }
        };
        v.addEventListener('loadedmetadata', setStart, { once: true });
      }

      v.play().catch((err) => {
        console.warn('Video auto-playback prevented:', err);
      });

      return v;
    }

    const videoA = createVideo(0);
    const videoB = createVideo(0.37);
    videoARef.current = videoA;
    videoBRef.current = videoB;

    let dirtyA = false;
    let dirtyB = false;
    let rvfcHandleA = null;
    let rvfcHandleB = null;

    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
      const onFrameA = () => {
        dirtyA = true;
        rvfcHandleA = videoA.requestVideoFrameCallback(onFrameA);
      };
      const onFrameB = () => {
        dirtyB = true;
        rvfcHandleB = videoB.requestVideoFrameCallback(onFrameB);
      };
      rvfcHandleA = videoA.requestVideoFrameCallback(onFrameA);
      rvfcHandleB = videoB.requestVideoFrameCallback(onFrameB);
    } else {
      dirtyA = true;
      dirtyB = true;
    }

    let pointer = { x: 0.5, y: 0.5 };
    let lastPointerPos = { x: 0.5, y: 0.5 };
    let lastMoveTime = 0;
    let glowActive = 0.0;

    let targetParallax = { x: 0, y: 0 };
    let currentParallax = { x: 0, y: 0 };

    let clickOrigin = { x: 0.5, y: 0.5 };
    let clickStartTime = -999;
    let isVisible = true;
    let animationFrameId = null;

    let debugMask = false;
    let singleStreamMode = false;

    // ─── Real Layout Text Mask Measurement ──────────────────────────────────
    let maskCenter = { x: 0.5, y: 0.38 };
    let maskHalfSize = { x: 0.34, y: 0.22 };

    const updateTextMaskBounds = () => {
      const copyEl = document.querySelector('.hero-copy');
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      if (copyEl) {
        const rect = copyEl.getBoundingClientRect();
        // UV space: y is flipped (0.0 bottom, 1.0 top)
        const centerX = (rect.left + rect.right) * 0.5 / vw;
        const centerY = 1.0 - ((rect.top + rect.bottom) * 0.5 / vh);
        const halfW = (rect.width * 0.5 / vw) + 0.08;
        const halfH = (rect.height * 0.5 / vh) + 0.07;
        maskCenter = {
          x: Math.max(0.1, Math.min(0.9, centerX)),
          y: Math.max(0.1, Math.min(0.9, centerY)),
        };
        maskHalfSize = {
          x: Math.max(0.18, halfW),
          y: Math.max(0.14, halfH),
        };
      }
    };

    updateTextMaskBounds();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateTextMaskBounds).catch(() => {});
    }

    const jumpToSeam = () => {
      if (videoA && videoA.duration && !isNaN(videoA.duration)) {
        videoA.currentTime = Math.max(0, videoA.duration - 0.3);
      }
      if (videoB && videoB.duration && !isNaN(videoB.duration)) {
        videoB.currentTime = Math.max(0, videoB.duration - 0.3);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === '`' || e.code === 'Backquote') {
        debugMask = !debugMask;
      }
      if (e.key === 'l' || e.key === 'L') {
        jumpToSeam();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.__toggleDebugMask = () => { debugMask = !debugMask; return debugMask; };
    window.__jumpToSeam = jumpToSeam;

    const handlePointerMove = (e) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const x = Math.max(0, Math.min(1, e.clientX / vw));
      const y = Math.max(0, Math.min(1, 1.0 - e.clientY / vh));

      const now = performance.now();
      const dt = Math.max(1, now - lastMoveTime);
      const dx = (x - lastPointerPos.x) * (vw / vh);
      const dy = y - lastPointerPos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const speed = dist / (dt * 0.001);

      const targetGlow = Math.min(1.0, speed * 0.5 + 0.15);
      glowActive = Math.max(glowActive, targetGlow);

      pointer = { x, y };
      lastPointerPos = { x, y };
      lastMoveTime = now;

      targetParallax = {
        x: (0.5 - x) * 0.012,
        y: (0.5 - y) * 0.012,
      };
    };

    const handlePointerLeave = () => {
      glowActive = 0.0;
      targetParallax = { x: 0, y: 0 };
    };

    const handleClick = (e) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      clickOrigin = {
        x: e.clientX / vw,
        y: 1.0 - e.clientY / vh,
      };
      clickStartTime = performance.now();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);
    window.addEventListener('click', handleClick, { passive: true });

    let dprScale = 1.0;
    let frameTimes = [];
    let lastFrameTimestamp = performance.now();

    const resizeCanvas = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * dprScale;
      const w = Math.floor(window.innerWidth * dpr);
      const h = Math.floor(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      updateTextMaskBounds();
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const handleVisibilityChange = () => {
      isVisible = !document.hidden;
      if (isVisible) {
        videoA.play().catch(() => {});
        if (!singleStreamMode) videoB.play().catch(() => {});
        lastFrameTimestamp = performance.now();
        updateTextMaskBounds();
      } else {
        videoA.pause();
        videoB.pause();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleContextLost = (e) => {
      e.preventDefault();
      console.warn('WebGL context lost, falling back to plain video.');
      setFallbackMode(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    let targetRateA = 1.0;
    let targetRateB = 0.98;
    let lastRateChange = performance.now();
    let firstFrameUploadedA = false;
    let firstFrameUploadedB = false;

    const safariFallbackTimer = setTimeout(() => {
      if (!firstFrameUploadedB || videoB.paused || videoB.currentTime === 0) {
        console.warn('Second video stream did not advance within 1.5s; activating single-video fallback mode.');
        singleStreamMode = true;
        if (firstFrameUploadedA && !canvasReady) {
          setCanvasReady(true);
        }
      }
    }, 1500);

    const startTime = performance.now();

    const render = (now) => {
      if (!isVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const delta = now - lastFrameTimestamp;
      lastFrameTimestamp = now;
      const dtSec = Math.max(0.001, delta * 0.001);
      const tSec = (now - startTime) * 0.001;

      if (now - lastMoveTime > 30) {
        glowActive = Math.max(0.0, glowActive - dtSec / GLOW_DECAY);
      }

      frameTimes.push(delta);
      if (frameTimes.length > 180) {
        frameTimes.shift();
        const sorted = [...frameTimes].sort((a, b) => a - b);
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        if (p95 > 22 && dprScale > 0.75) {
          dprScale = 0.75;
          resizeCanvas();
        }
      }

      if (now - lastRateChange > 4000) {
        targetRateA = 0.92 + Math.random() * 0.12;
        targetRateB = 0.92 + Math.random() * 0.12;
        lastRateChange = now;
      }
      if (videoA.playbackRate) {
        videoA.playbackRate += (targetRateA - videoA.playbackRate) * 0.05;
      }
      if (videoB.playbackRate && !singleStreamMode) {
        videoB.playbackRate += (targetRateB - videoB.playbackRate) * 0.05;
      }

      try {
        if ((dirtyA || !firstFrameUploadedA) && videoA.readyState >= 2) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texA);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoA);
          dirtyA = false;
          firstFrameUploadedA = true;
        }
        if (!singleStreamMode && (dirtyB || !firstFrameUploadedB) && videoB.readyState >= 2) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, texB);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoB);
          dirtyB = false;
          firstFrameUploadedB = true;
        }
      } catch (err) {
        console.warn('WebGL texture upload error:', err);
        setFallbackMode(true);
        return;
      }

      if (firstFrameUploadedA && (singleStreamMode || firstFrameUploadedB) && !canvasReady) {
        setCanvasReady(true);
      }

      currentParallax.x += (targetParallax.x - currentParallax.x) * 0.05;
      currentParallax.y += (targetParallax.y - currentParallax.y) * 0.05;

      let clickProgress = -1.0;
      if (clickStartTime > 0) {
        const elapsed = (now - clickStartTime) / 1200.0;
        if (elapsed < 1.0) {
          clickProgress = elapsed;
        } else {
          clickStartTime = -999;
        }
      }

      const blendWeight = singleStreamMode ? 0.0 : (0.5 + 0.15 * Math.sin(tSec * 0.35));

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.uniform1f(uLocs.blendWeight, blendWeight);
      gl.uniform2f(uLocs.resolution, canvas.width, canvas.height);
      gl.uniform2f(uLocs.pointer, pointer.x, pointer.y);
      gl.uniform1f(uLocs.glowActive, glowActive);
      gl.uniform1f(uLocs.glowRadius, GLOW_RADIUS);
      gl.uniform1f(uLocs.glowStrength, GLOW_STRENGTH);
      gl.uniform1f(uLocs.rippleAmp, RIPPLE_AMP);
      gl.uniform1f(uLocs.ringStrength, RING_STRENGTH);
      gl.uniform2f(uLocs.parallax, currentParallax.x, currentParallax.y);
      gl.uniform2f(uLocs.clickOrigin, clickOrigin.x, clickOrigin.y);
      gl.uniform1f(uLocs.clickProgress, clickProgress);
      gl.uniform1f(uLocs.ripplePhase, tSec);
      gl.uniform1f(uLocs.debugMask, debugMask ? 1.0 : 0.0);
      gl.uniform2f(uLocs.maskCenter, maskCenter.x, maskCenter.y);
      gl.uniform2f(uLocs.maskHalfSize, maskHalfSize.x, maskHalfSize.y);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearTimeout(safariFallbackTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('resize', resizeCanvas);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      delete window.__toggleDebugMask;
      delete window.__jumpToSeam;

      if (rvfcHandleA && videoA.cancelVideoFrameCallback) videoA.cancelVideoFrameCallback(rvfcHandleA);
      if (rvfcHandleB && videoB.cancelVideoFrameCallback) videoB.cancelVideoFrameCallback(rvfcHandleB);

      videoA.pause();
      videoB.pause();
      videoA.src = '';
      videoB.src = '';

      if (gl) {
        gl.deleteTexture(texA);
        gl.deleteTexture(texB);
        gl.deleteBuffer(positionBuffer);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
      }
    };
  }, [reducedMotion]);

  if (reducedMotion) {
    return (
      <div className="hero-interactive-container" aria-hidden="true">
        <div
          className="hero-poster hero-poster--static"
          style={{ backgroundImage: 'url(/bg/poster.jpg)' }}
        />
      </div>
    );
  }

  if (fallbackMode) {
    return (
      <div className="hero-interactive-container" aria-hidden="true">
        <div
          className={`hero-poster ${canvasReady ? 'is-faded' : ''}`}
          style={{ backgroundImage: 'url(/bg/poster.jpg)' }}
        />
        <video
          autoPlay
          loop
          muted
          playsInline
          className="hero-fallback-video"
          onCanPlay={() => setCanvasReady(true)}
        >
          <source src="/bg/bg.mp4" type="video/mp4" />
          <source src="/bg/bg.webm" type="video/webm" />
        </video>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="hero-interactive-container" aria-hidden="true">
      <div
        className={`hero-poster ${canvasReady ? 'is-faded' : ''}`}
        style={{ backgroundImage: 'url(/bg/poster.jpg)' }}
      />
      <canvas
        ref={canvasRef}
        className={`hero-webgl-canvas ${canvasReady ? 'is-ready' : ''}`}
      />
    </div>
  );
}

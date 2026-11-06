import { useEffect, useRef, useState, useCallback } from 'react';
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
uniform vec2 u_videoResolution;   // 1280, 720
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
uniform vec2 u_ledeCenter;        // tighter lede center in UV space
uniform vec2 u_ledeHalfSize;      // tighter lede half size + padding in UV space
uniform vec2 u_buttonsCenter;     // hero buttons center in UV space
uniform vec2 u_buttonsHalfSize;   // hero buttons half size + padding in UV space
uniform float u_statsTop;         // top of stats row in UV space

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
  // Elliptical falloff around hero copy block, strengthened at badge & headline to ~24%
  vec2 maskDiff = (uv - u_maskCenter) / max(vec2(0.001), u_maskHalfSize);
  float maskDist = length(maskDiff);
  float textDim = smoothstep(0.65, 1.55, maskDist);
  float textMask = mix(0.24, 1.0, textDim);

  // 10. Second, tighter attenuation mask centred on lede rect (dims to ~15% with soft edge)
  vec2 ledeDiff = (uv - u_ledeCenter) / max(vec2(0.001), u_ledeHalfSize);
  float ledeDist = length(ledeDiff);
  float ledeDim = smoothstep(0.60, 1.45, ledeDist);
  float ledeMask = mix(0.15, 1.0, ledeDim);

  // 11. Hero actions button attenuation mask (dims to ~30% with soft edge)
  vec2 buttonsDiff = (uv - u_buttonsCenter) / max(vec2(0.001), u_buttonsHalfSize);
  float buttonsDist = length(buttonsDiff);
  float buttonsDim = smoothstep(0.65, 1.45, buttonsDist);
  float buttonsMask = mix(0.30, 1.0, buttonsDim);

  // 12. Bottom attenuation band under stats row (positioned from stats rect, dims to ~35%)
  float statsRamp = smoothstep(0.0, u_statsTop, uv.y);
  float statsMask = mix(0.35, 1.0, statsRamp);

  // 13. Soft Edge Vignette
  vec2 vigCoord = (v_uv - 0.5) * vec2(screenAspect > 1.0 ? 1.0 : screenAspect, screenAspect > 1.0 ? 1.0 / screenAspect : 1.0);
  float vigDist = length(vigCoord);
  float vignette = smoothstep(0.72, 0.32, vigDist);

  // 14. Output Color with optional Red Debug Mask Overlay
  vec3 finalColor = videoColor * textMask * ledeMask * buttonsMask * statsMask * vignette;
  if (u_debugMask > 0.5) {
    float maskIntensity = (1.0 - textDim) * 0.35 + (1.0 - ledeDim) * 0.35 + (1.0 - buttonsDim) * 0.30 + (1.0 - statsRamp) * 0.25;
    finalColor = mix(finalColor, vec3(0.95, 0.12, 0.12), clamp(maskIntensity * 0.72, 0.0, 1.0));
  }
  outColor = vec4(finalColor, 1.0);
}
`;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function initProgramAsync(gl, vsSource, fsSource, onReady, onError) {
  const extParallel = gl.getExtension('KHR_parallel_shader_compile');
  const vs = createShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (extParallel) {
    let checkId = null;
    const checkLink = () => {
      if (gl.getProgramParameter(program, extParallel.COMPLETION_STATUS_KHR)) {
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          const info = gl.getProgramInfoLog(program);
          gl.deleteProgram(program);
          onError(new Error('Program link error: ' + info));
          return;
        }
        onReady(program, vs, fs);
      } else {
        checkId = requestAnimationFrame(checkLink);
      }
    };
    checkId = requestAnimationFrame(checkLink);
    return () => cancelAnimationFrame(checkId);
  } else {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      onError(new Error('Program link error: ' + info));
      return () => {};
    }
    onReady(program, vs, fs);
    return () => {};
  }
}

export default function InteractiveHeroBackground() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const videoARef = useRef(null);
  const videoBRef = useRef(null);

  const [canvasReady, setCanvasReady] = useState(false);
  const [posterRemoved, setPosterRemoved] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [debugActive, setDebugActive] = useState(false);
  const [debugInfo, setDebugInfo] = useState({ dps: 0, mode: '', dpr: 1.0 });

  const handleCanvasTransitionEnd = useCallback((e) => {
    if (e.propertyName === 'opacity') {
      setPosterRemoved(true);
    }
  }, []);

  useEffect(() => {
    if (canvasReady) {
      const timer = setTimeout(() => {
        setPosterRemoved(true);
      }, 850);
      return () => clearTimeout(timer);
    }
  }, [canvasReady]);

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

    // Detect device capabilities
    const isCoarsePointer = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isLowConcurrency = typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
    const isSaveData = typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData === true;
    const isConstrained = Boolean(isCoarsePointer || isLowConcurrency || isSaveData);

    let singleStreamMode = isConstrained;
    let dprScale = isConstrained ? 0.75 : 1.0;
    const minFrameInterval = isConstrained ? (1000 / 30) : 0; // 30fps cap for constrained devices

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

    let program = null;
    let vsShader = null;
    let fsShader = null;
    let vao = null;
    let positionBuffer = null;
    let texA = null;
    let texB = null;
    let uLocs = null;

    let videoA = null;
    let videoB = null;
    let rvfcHandleA = null;
    let rvfcHandleB = null;
    let dirtyA = false;
    let dirtyB = false;

    let isVisible = true;
    let animationFrameId = null;
    let lastRenderTimestamp = 0;
    let lastFrameTimestamp = performance.now();
    let frameTimes = [];
    let isTornDown = false;

    // Dev draw-call tracking
    let drawCount = 0;
    let lastDpsTimestamp = performance.now();
    let currentDps = 0;

    // Pointer & interaction state
    let pointer = { x: 0.5, y: 0.5 };
    let lastPointerPos = { x: 0.5, y: 0.5 };
    let lastMoveTime = 0;
    let glowActive = 0.0;
    let targetParallax = { x: 0, y: 0 };
    let currentParallax = { x: 0, y: 0 };
    let clickOrigin = { x: 0.5, y: 0.5 };
    let clickStartTime = -999;
    let debugMask = false;

    // Text legibility mask bounds
    let maskCenter = { x: 0.5, y: 0.38 };
    let maskHalfSize = { x: 0.34, y: 0.22 };
    let ledeCenter = { x: 0.5, y: 0.28 };
    let ledeHalfSize = { x: 0.22, y: 0.06 };
    let buttonsCenter = { x: 0.5, y: 0.22 };
    let buttonsHalfSize = { x: 0.22, y: 0.05 };
    let statsTop = 0.12;

    const updateTextMaskBounds = () => {
      const copyEl = document.querySelector('.hero-copy');
      const h1El = document.querySelector('.hero-h1');
      const badgeEl = document.querySelector('.badge');
      const ledeEl = document.querySelector('.lede');
      const statsEl = document.querySelector('.stats');
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;

      if (copyEl) {
        const targetEl = h1El || copyEl;
        const rect = targetEl.getBoundingClientRect();
        const badgeRect = badgeEl ? badgeEl.getBoundingClientRect() : rect;
        const top = Math.min(rect.top, badgeRect.top);
        const bottom = Math.max(rect.bottom, badgeRect.bottom);
        const left = Math.min(rect.left, badgeRect.left);
        const right = Math.max(rect.right, badgeRect.right);

        const centerX = (left + right) * 0.5 / vw;
        const centerY = 1.0 - ((top + bottom) * 0.5 / vh);
        const halfW = ((right - left) * 0.5 / vw) + 0.08;
        const halfH = ((bottom - top) * 0.5 / vh) + 0.06;
        maskCenter = {
          x: Math.max(0.1, Math.min(0.9, centerX)),
          y: Math.max(0.1, Math.min(0.9, centerY)),
        };
        maskHalfSize = {
          x: Math.max(0.18, halfW),
          y: Math.max(0.12, halfH),
        };
      }

      if (ledeEl) {
        const rect = ledeEl.getBoundingClientRect();
        const centerX = (rect.left + rect.right) * 0.5 / vw;
        const centerY = 1.0 - ((rect.top + rect.bottom) * 0.5 / vh);
        const halfW = (rect.width * 0.5 / vw) + 0.045;
        const halfH = (rect.height * 0.5 / vh) + 0.035;
        ledeCenter = {
          x: Math.max(0.1, Math.min(0.9, centerX)),
          y: Math.max(0.1, Math.min(0.9, centerY)),
        };
        ledeHalfSize = {
          x: Math.max(0.15, halfW),
          y: Math.max(0.04, halfH),
        };
      }

      const actionsEl = document.querySelector('.hero-actions');
      if (actionsEl) {
        const rect = actionsEl.getBoundingClientRect();
        const centerX = (rect.left + rect.right) * 0.5 / vw;
        const centerY = 1.0 - ((rect.top + rect.bottom) * 0.5 / vh);
        const halfW = (rect.width * 0.5 / vw) + 0.06;
        const halfH = (rect.height * 0.5 / vh) + 0.045;
        buttonsCenter = {
          x: Math.max(0.1, Math.min(0.9, centerX)),
          y: Math.max(0.1, Math.min(0.9, centerY)),
        };
        buttonsHalfSize = {
          x: Math.max(0.15, halfW),
          y: Math.max(0.04, halfH),
        };
      }

      if (statsEl) {
        const rect = statsEl.getBoundingClientRect();
        statsTop = Math.max(0.08, Math.min(0.25, 1.0 - (rect.top / vh) + 0.025));
      }
    };

    updateTextMaskBounds();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateTextMaskBounds).catch(() => {});
    }

    const resizeCanvas = () => {
      if (!canvas || !gl) return;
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

    function createVideo(startTimeFraction = 0) {
      const v = document.createElement('video');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';

      // Order webm first so modern browsers download the smaller VP9 stream
      const sourceWebm = document.createElement('source');
      sourceWebm.src = '/bg/bg.webm';
      sourceWebm.type = 'video/webm';
      v.appendChild(sourceWebm);

      const sourceMp4 = document.createElement('source');
      sourceMp4.src = '/bg/bg.mp4';
      sourceMp4.type = 'video/mp4';
      v.appendChild(sourceMp4);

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

    // Interaction Listeners
    const handleKeyDown = (e) => {
      if (e.key === '`' || e.code === 'Backquote') {
        debugMask = !debugMask;
        if ((import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true')) {
          setDebugActive(debugMask);
          setDebugInfo({
            dps: currentDps,
            mode: isConstrained ? 'Constrained (30fps cap)' : 'Desktop (Uncapped)',
            dpr: dprScale,
          });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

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

    const handleVisibilityChange = () => {
      isVisible = !document.hidden;
      if (isVisible) {
        if (videoA) videoA.play().catch(() => {});
        if (videoB && !singleStreamMode) videoB.play().catch(() => {});
        lastFrameTimestamp = performance.now();
        updateTextMaskBounds();
      } else {
        if (videoA) videoA.pause();
        if (videoB) videoB.pause();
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
    const startTime = performance.now();

    const render = (now) => {
      if (isTornDown) return;

      if (!isVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      // 30fps cap on constrained devices
      if (minFrameInterval > 0) {
        if (now - lastRenderTimestamp < minFrameInterval - 2) {
          animationFrameId = requestAnimationFrame(render);
          return;
        }
        if (now - lastRenderTimestamp > minFrameInterval * 2) {
          lastRenderTimestamp = now;
        } else {
          lastRenderTimestamp += minFrameInterval;
        }
      } else {
        lastRenderTimestamp = now;
      }

      const delta = now - lastFrameTimestamp;
      lastFrameTimestamp = now;
      const dtSec = Math.max(0.001, delta * 0.001);
      const tSec = (now - startTime) * 0.001;

      if (now - lastMoveTime > 30) {
        glowActive = Math.max(0.0, glowActive - dtSec / GLOW_DECAY);
      }

      // Adaptive DPR stepping on unconstrained desktop
      if (!isConstrained) {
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
      }

      if (now - lastRateChange > 4000) {
        targetRateA = 0.92 + Math.random() * 0.12;
        targetRateB = 0.92 + Math.random() * 0.12;
        lastRateChange = now;
      }
      if (videoA && videoA.playbackRate) {
        videoA.playbackRate += (targetRateA - videoA.playbackRate) * 0.05;
      }
      if (videoB && videoB.playbackRate && !singleStreamMode) {
        videoB.playbackRate += (targetRateB - videoB.playbackRate) * 0.05;
      }

      // Upload textures from ready video frames
      try {
        if (videoA && (dirtyA || !firstFrameUploadedA) && videoA.readyState >= 2) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texA);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoA);
          dirtyA = false;
          firstFrameUploadedA = true;
        }
        if (!singleStreamMode && videoB && (dirtyB || !firstFrameUploadedB) && videoB.readyState >= 2) {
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

      if (firstFrameUploadedA && (singleStreamMode || firstFrameUploadedB)) {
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
      gl.uniform2f(uLocs.ledeCenter, ledeCenter.x, ledeCenter.y);
      gl.uniform2f(uLocs.ledeHalfSize, ledeHalfSize.x, ledeHalfSize.y);
      gl.uniform2f(uLocs.buttonsCenter, buttonsCenter.x, buttonsCenter.y);
      gl.uniform2f(uLocs.buttonsHalfSize, buttonsHalfSize.x, buttonsHalfSize.y);
      gl.uniform1f(uLocs.statsTop, statsTop);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if ((import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true')) {
        drawCount++;
        if (now - lastDpsTimestamp >= 1000) {
          currentDps = Math.round((drawCount * 1000) / (now - lastDpsTimestamp));
          drawCount = 0;
          lastDpsTimestamp = now;
          if (typeof window !== 'undefined') {
            window.__heroDrawCallsPerSec = currentDps;
            window.__heroDrawCallHistory = (window.__heroDrawCallHistory || []).concat(currentDps);
          }
          if (debugMask) {
            setDebugInfo({
              dps: currentDps,
              mode: isConstrained ? 'Constrained (30fps cap)' : 'Desktop (Uncapped)',
              dpr: dprScale,
            });
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    // Parallel Shader Compile & Deferred Video Initialization
    const cancelProgramCheck = initProgramAsync(
      gl,
      VERTEX_SHADER_SRC,
      FRAGMENT_SHADER_SRC,
      (compiledProgram, vs, fs) => {
        if (isTornDown) return;
        program = compiledProgram;
        vsShader = vs;
        fsShader = fs;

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

        uLocs = {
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
          ledeCenter: gl.getUniformLocation(program, 'u_ledeCenter'),
          ledeHalfSize: gl.getUniformLocation(program, 'u_ledeHalfSize'),
          buttonsCenter: gl.getUniformLocation(program, 'u_buttonsCenter'),
          buttonsHalfSize: gl.getUniformLocation(program, 'u_buttonsHalfSize'),
          statsTop: gl.getUniformLocation(program, 'u_statsTop'),
        };

        texA = setupTexture(gl.TEXTURE0);
        texB = setupTexture(gl.TEXTURE1);

        gl.useProgram(program);
        gl.uniform1i(uLocs.texA, 0);
        gl.uniform1i(uLocs.texB, 1);
        gl.uniform2f(uLocs.videoResolution, 1280, 720);
        gl.uniform1f(uLocs.glowRadius, GLOW_RADIUS);
        gl.uniform1f(uLocs.glowStrength, GLOW_STRENGTH);
        gl.uniform1f(uLocs.rippleAmp, RIPPLE_AMP);
        gl.uniform1f(uLocs.ringStrength, RING_STRENGTH);
        gl.uniform1f(uLocs.debugMask, 0.0);

        // Defer video loading until after window load event + idle callback
        const startVideos = () => {
          if (isTornDown) return;
          videoA = createVideo(0);
          videoARef.current = videoA;

          if (!singleStreamMode) {
            videoB = createVideo(0.37);
            videoBRef.current = videoB;
          }

          if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
            const onFrameA = () => {
              dirtyA = true;
              if (videoA && videoA.requestVideoFrameCallback) {
                rvfcHandleA = videoA.requestVideoFrameCallback(onFrameA);
              }
            };
            rvfcHandleA = videoA.requestVideoFrameCallback(onFrameA);

            if (!singleStreamMode && videoB) {
              const onFrameB = () => {
                dirtyB = true;
                if (videoB && videoB.requestVideoFrameCallback) {
                  rvfcHandleB = videoB.requestVideoFrameCallback(onFrameB);
                }
              };
              rvfcHandleB = videoB.requestVideoFrameCallback(onFrameB);
            }
          } else {
            dirtyA = true;
            dirtyB = true;
          }

          if ((import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true') && typeof window !== 'undefined') {
            window.__heroVideos = {
              get videoA() { return videoA; },
              get videoB() { return videoB; },
            };
            window.__heroSeek = async (timeA, timeB, rateA, rateB) => {
              if (!videoA) return false;
              videoA.pause();
              videoA.currentTime = timeA;
              if (typeof rateA === 'number') {
                targetRateA = rateA;
                try { videoA.playbackRate = rateA; } catch {}
              }
              if (videoB && typeof timeB === 'number') {
                videoB.pause();
                videoB.currentTime = timeB;
                if (typeof rateB === 'number') {
                  targetRateB = rateB;
                  try { videoB.playbackRate = rateB; } catch {}
                }
              }
              dirtyA = true;
              dirtyB = true;
              await new Promise((resolve) => {
                let count = 0;
                const check = () => {
                  count++;
                  if ((!videoA.seeking && (!videoB || !videoB.seeking)) || count > 25) {
                    resolve();
                  } else {
                    setTimeout(check, 20);
                  }
                };
                setTimeout(check, 20);
              });
              dirtyA = true;
              dirtyB = true;
              render();
              return true;
            };
            window.__toggleDebugMask = () => {
              debugMask = !debugMask;
              setDebugActive(debugMask);
              return debugMask;
            };
            window.__jumpToSeam = (seamTime = 0.0) => {
              if (videoA) {
                videoA.currentTime = seamTime;
                dirtyA = true;
              }
              if (videoB && typeof videoB.duration === 'number') {
                videoB.currentTime = (seamTime + videoB.duration * 0.37) % videoB.duration;
                dirtyB = true;
              }
              render();
            };
          }

          animationFrameId = requestAnimationFrame(render);
        };

        if ((import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true') && typeof window !== 'undefined') {
          window.__heroStartVideos = startVideos;
        }

        const onIdle = () => {
          if ('requestIdleCallback' in window) {
            window.requestIdleCallback(startVideos, { timeout: 2500 });
          } else {
            setTimeout(startVideos, 150);
          }
        };

        if (document.readyState === 'complete') {
          onIdle();
        } else {
          window.addEventListener('load', onIdle, { once: true });
        }
      },
      (err) => {
        console.warn('Shader initialization error:', err);
        setFallbackMode(true);
      }
    );

    return () => {
      isTornDown = true;
      cancelProgramCheck();
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('resize', resizeCanvas);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      if ((import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true') && typeof window !== 'undefined') {
        delete window.__heroVideos;
        delete window.__heroSeek;
        delete window.__heroStartVideos;
        delete window.__toggleDebugMask;
        delete window.__jumpToSeam;
        delete window.__heroDrawCallsPerSec;
        delete window.__heroDrawCallHistory;
      }
      if (rvfcHandleA && videoA?.cancelVideoFrameCallback) videoA.cancelVideoFrameCallback(rvfcHandleA);
      if (rvfcHandleB && videoB?.cancelVideoFrameCallback) videoB.cancelVideoFrameCallback(rvfcHandleB);

      if (videoA) {
        videoA.pause();
        videoA.src = '';
      }
      if (videoB) {
        videoB.pause();
        videoB.src = '';
      }

      if (gl) {
        if (texA) gl.deleteTexture(texA);
        if (texB) gl.deleteTexture(texB);
        if (positionBuffer) gl.deleteBuffer(positionBuffer);
        if (vao) gl.deleteVertexArray(vao);
        if (program) gl.deleteProgram(program);
        if (vsShader) gl.deleteShader(vsShader);
        if (fsShader) gl.deleteShader(fsShader);
      }
    };
  }, [reducedMotion]);

  if (reducedMotion) {
    return (
      <div className="hero-interactive-container" aria-hidden="true">
        <img
          src="/bg/poster.jpg"
          alt=""
          fetchpriority="high"
          decoding="async"
          className="hero-poster-img hero-poster-img--static"
        />
      </div>
    );
  }

  if (fallbackMode) {
    return (
      <div className="hero-interactive-container" aria-hidden="true">
        <img
          src="/bg/poster.jpg"
          alt=""
          fetchpriority="high"
          decoding="async"
          className={`hero-poster-img ${canvasReady ? 'is-faded' : ''}`}
        />
        <video
          autoPlay
          loop
          muted
          playsInline
          className="hero-fallback-video"
          onCanPlay={() => setCanvasReady(true)}
        >
          <source src="/bg/bg.webm" type="video/webm" />
          <source src="/bg/bg.mp4" type="video/mp4" />
        </video>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="hero-interactive-container" aria-hidden="true">
      {!posterRemoved && (
        <img
          src="/bg/poster.jpg"
          alt=""
          fetchpriority="high"
          decoding="async"
          className="hero-poster-img"
        />
      )}
      <canvas
        ref={canvasRef}
        className={`hero-webgl-canvas ${canvasReady ? 'is-ready' : ''}`}
        onTransitionEnd={handleCanvasTransitionEnd}
      />
      {(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_HOOKS === 'true') && debugActive && (
        <div
          className="hero-debug-overlay"
          style={{
            position: 'fixed',
            top: 16,
            left: 16,
            zIndex: 99999,
            background: 'rgba(0, 0, 0, 0.85)',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            padding: '8px 12px',
            color: '#00ff88',
            fontFamily: 'monospace',
            fontSize: '12px',
            lineHeight: '1.5',
            borderRadius: '6px',
            pointerEvents: 'none',
          }}
        >
          <div>Draw Calls: {debugInfo.dps} draws/sec</div>
          <div>Mode: {debugInfo.mode}</div>
          <div>DPR Scale: {debugInfo.dpr}</div>
        </div>
      )}
    </div>
  );
}

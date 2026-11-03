import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * InteractiveRibbon — 3D WebGL liquid-metal particle ribbon.
 * Features:
 * - Parametric 3D S-curve twisting ribbon topology matching Vesper.ai
 * - Cursor interactive 3D parallax tilt + local fluid wave displacement
 * - Fine-grained stippled particle texture and volumetric rim lighting
 * - Smooth lerped physics with inertia and gentle idle breathing
 * - Full responsive resize and retina scaling support (clamped to dpr 2 for 60fps)
 */
export default function InteractiveRibbon() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // ─── Scene, Camera, Renderer ─────────────────────────────────────
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000000, 0.08);

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 7.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // ─── Parametric Ribbon Geometry ──────────────────────────────────
    const cols = 280; // longitudinal segments
    const rows = 64;  // latitudinal segments
    const vertexCount = (cols + 1) * (rows + 1);

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const basePositions = new Float32Array(vertexCount * 3);
    const indices = [];

    let ptr = 0;
    let uvPtr = 0;
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1; // [-1, 1]
      for (let r = 0; r <= rows; r++) {
        const v = (r / rows) * 2 - 1; // [-1, 1]

        // Backbone curve: elegant horizontal S-curve flowing across the screen
        const bx = u * 6.8;
        const by = Math.sin(u * 2.1 - 0.2) * 1.5 - Math.cos(u * 3.4) * 0.25 - 0.15;
        const bz = Math.cos(u * 1.9) * 1.7 - 0.4;

        // Twist angle along backbone
        const twist = u * 3.6 + Math.sin(u * 2.4) * 0.6;
        const ribbonWidth = 1.35 + 0.65 * Math.sin(u * 1.8) * Math.sin(u * 1.8);

        // Orthogonal vectors for ribbon thickness/width
        const nx = -Math.sin(twist) * Math.cos(u * 1.2);
        const ny = Math.cos(twist);
        const nz = Math.sin(twist) * Math.sin(u * 1.2);

        const x = bx + nx * (v * ribbonWidth);
        const y = by + ny * (v * ribbonWidth);
        const z = bz + nz * (v * ribbonWidth);

        positions[ptr] = x;
        positions[ptr + 1] = y;
        positions[ptr + 2] = z;

        basePositions[ptr] = x;
        basePositions[ptr + 1] = y;
        basePositions[ptr + 2] = z;

        uvs[uvPtr] = c / cols;
        uvs[uvPtr + 1] = r / rows;

        ptr += 3;
        uvPtr += 2;
      }
    }

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const a = c * (rows + 1) + r;
        const b = (c + 1) * (rows + 1) + r;
        const d = c * (rows + 1) + (r + 1);
        const e = (c + 1) * (rows + 1) + (r + 1);

        indices.push(a, b, d);
        indices.push(b, e, d);
      }
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // ─── Ribbon Custom Shaders (Liquid-Metal Surface) ────────────────
    const uniforms = {
      u_time: { value: 0 },
      u_mouse: { value: new THREE.Vector2(0, 0) },
      u_mouse_speed: { value: 0 },
    };

    const ribbonMaterial = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        uniform float u_time;
        uniform vec2 u_mouse;
        uniform float u_mouse_speed;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying float vDisplacement;

        // Simplex-style 2D hash noise
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);

          vec3 pos = position;

          // Organic ambient fluid undulation
          float wave1 = sin(pos.x * 0.85 + u_time * 0.9) * 0.28;
          float wave2 = cos(pos.y * 1.2 - u_time * 0.65) * 0.18;
          float wave3 = sin((pos.x + pos.z) * 1.1 + u_time * 0.8) * 0.12;
          float idleDisplace = wave1 + wave2 + wave3;

          // Interactive cursor ripple
          // Project position to screen space normalized [-1, 1]
          vec4 screenPos = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          vec2 ndc = screenPos.xy / screenPos.w;
          float distToMouse = length(ndc - u_mouse);

          float cursorForce = exp(-distToMouse * distToMouse * 3.5) * (0.65 + u_mouse_speed * 1.5);
          float cursorWave = sin(distToMouse * 14.0 - u_time * 4.0) * cursorForce * 0.35;

          float totalDisplace = idleDisplace + cursorForce * 0.4 + cursorWave;
          vDisplacement = totalDisplace;

          pos += normal * totalDisplace;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          vViewPosition = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float u_time;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying float vDisplacement;

        // Pseudo-random grain
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(41.9, 289.3))) * 43758.5453);
        }

        void main() {
          vec3 viewDir = normalize(vViewPosition);
          vec3 normal = normalize(vNormal);

          // Fresnel rim lighting (silvery metallic sheen)
          float fresnel = pow(1.0 - abs(dot(viewDir, normal)), 2.4);

          // Specular highlights
          vec3 lightDir = normalize(vec3(0.3, 0.8, 1.0));
          vec3 halfVec = normalize(lightDir + viewDir);
          float spec = pow(max(dot(normal, halfVec), 0.0), 32.0);

          // Subtle procedural film grain
          float grain = hash(vUv * 800.0 + fract(u_time * 0.05)) * 0.16;

          // Soft edge alpha falloff along ribbon width (vUv.y in [0, 1])
          float edgeAlpha = smoothstep(1.0, 0.4, abs(vUv.y * 2.0 - 1.0));

          // Longitudinal fade at extreme screen edges
          float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);

          // Base silver-white gradient with liquid dark folds
          vec3 coreColor = vec3(0.92, 0.94, 0.98);
          vec3 midColor = vec3(0.55, 0.58, 0.65);
          vec3 deepColor = vec3(0.08, 0.09, 0.12);

          vec3 color = mix(deepColor, midColor, fresnel * 0.8 + 0.2);
          color = mix(color, coreColor, spec * 0.85 + fresnel * 0.55 + vDisplacement * 0.25);
          color += vec3(grain);

          float alpha = (fresnel * 0.85 + spec * 0.6 + 0.35) * edgeAlpha * endFade;
          alpha = clamp(alpha, 0.0, 0.92);

          gl_FragColor = vec4(color, alpha);
        }
      `,
    });

    const ribbonMesh = new THREE.Mesh(geometry, ribbonMaterial);
    scene.add(ribbonMesh);

    // ─── Particle Layer (Stippled Particle Stars on Ribbon) ──────────
    const particleGeometry = geometry.clone();
    const particleMaterial = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float u_time;
        uniform vec2 u_mouse;
        uniform float u_mouse_speed;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vUv = uv;
          vec3 pos = position;

          // Same wave animation so particles sync with ribbon
          float wave1 = sin(pos.x * 0.85 + u_time * 0.9) * 0.28;
          float wave2 = cos(pos.y * 1.2 - u_time * 0.65) * 0.18;
          float wave3 = sin((pos.x + pos.z) * 1.1 + u_time * 0.8) * 0.12;

          vec4 screenPos = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          vec2 ndc = screenPos.xy / screenPos.w;
          float distToMouse = length(ndc - u_mouse);

          float cursorForce = exp(-distToMouse * distToMouse * 3.5) * (0.65 + u_mouse_speed * 1.5);
          float cursorWave = sin(distToMouse * 14.0 - u_time * 4.0) * cursorForce * 0.35;

          pos += normal * (wave1 + wave2 + wave3 + cursorForce * 0.4 + cursorWave + 0.02);

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          // Attenuate point size by distance to camera
          float pSize = (2.2 / -mvPosition.z) * (1.0 + cursorForce * 1.2);
          gl_PointSize = clamp(pSize, 1.2, 5.0);

          float edgeAlpha = smoothstep(1.0, 0.5, abs(uv.y * 2.0 - 1.0));
          float endFade = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x);
          vAlpha = edgeAlpha * endFade * 0.65;
        }
      `,
      fragmentShader: `
        varying float vAlpha;

        void main() {
          // Circular particle shape with soft glow
          float r = length(gl_PointCoord - vec2(0.5));
          if (r > 0.5) discard;
          float intensity = smoothstep(0.5, 0.0, r);

          gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), intensity * vAlpha);
        }
      `,
    });

    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // ─── Ambient Floating Space Dust ─────────────────────────────────
    const dustCount = 200;
    const dustGeometry = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount * 3; i += 3) {
      dustPositions[i] = (Math.random() - 0.5) * 16;
      dustPositions[i + 1] = (Math.random() - 0.5) * 8;
      dustPositions[i + 2] = (Math.random() - 0.5) * 6;
    }
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));

    const dustMaterial = new THREE.PointsMaterial({
      size: 1.8,
      color: 0xc8d4e8,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);

    // ─── Interactive Mouse Tracking with Smooth Inertia ──────────────
    const mouse = {
      targetX: 0,
      targetY: 0,
      currentX: 0,
      currentY: 0,
      lastX: 0,
      lastY: 0,
      speed: 0,
      targetSpeed: 0,
    };

    const onPointerMove = (e) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = -(e.clientY / window.innerHeight) * 2 + 1;

      mouse.targetX = x;
      mouse.targetY = y;

      const dx = x - mouse.lastX;
      const dy = y - mouse.lastY;
      mouse.targetSpeed = Math.sqrt(dx * dx + dy * dy) * 10;
      mouse.lastX = x;
      mouse.lastY = y;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // ─── Responsive Resize ───────────────────────────────────────────
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    };

    window.addEventListener('resize', onResize);

    // ─── Animation Loop (60+ FPS) ────────────────────────────────────
    let animationFrameId;
    let clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      const elapsedTime = clock.getElapsedTime();

      // Smooth lerp mouse towards target
      mouse.currentX += (mouse.targetX - mouse.currentX) * 0.055;
      mouse.currentY += (mouse.targetY - mouse.currentY) * 0.055;
      mouse.speed += (mouse.targetSpeed - mouse.speed) * 0.08;
      mouse.targetSpeed *= 0.92; // decay

      // Update shader uniforms
      uniforms.u_time.value = elapsedTime;
      uniforms.u_mouse.value.set(mouse.currentX, mouse.currentY);
      uniforms.u_mouse_speed.value = mouse.speed;

      // 3D Parallax Tilt of the entire scene
      ribbonMesh.rotation.x = mouse.currentY * 0.18 + Math.sin(elapsedTime * 0.3) * 0.04;
      ribbonMesh.rotation.y = mouse.currentX * 0.28 + Math.cos(elapsedTime * 0.25) * 0.05;
      ribbonMesh.position.y = mouse.currentY * 0.25;

      particles.rotation.x = ribbonMesh.rotation.x;
      particles.rotation.y = ribbonMesh.rotation.y;
      particles.position.y = ribbonMesh.position.y;

      // Ambient dust rotation
      dust.rotation.y = elapsedTime * 0.02 + mouse.currentX * 0.1;
      dust.rotation.x = elapsedTime * 0.01;

      renderer.render(scene, camera);
    };

    animate();

    // ─── Cleanup ─────────────────────────────────────────────────────
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animationFrameId);

      geometry.dispose();
      particleGeometry.dispose();
      dustGeometry.dispose();
      ribbonMaterial.dispose();
      particleMaterial.dispose();
      dustMaterial.dispose();
      renderer.dispose();

      if (container && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="interactive-ribbon-canvas"
      aria-hidden="true"
    />
  );
}

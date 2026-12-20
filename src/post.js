import * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Final pass = three's OutputPass (tone mapping + sRGB) extended with, in the same full-screen draw:
//  - light contrast-limited sharpening (restores crispness lost to MSAA resolve / sub-native pixel ratio on tablets)
//  - filmic grade: saturation, gentle S-curve contrast, vignette
//  - dithering (no banding in sky gradients on 8-bit tablet screens)
// Costs four extra texture taps per pixel, no extra pass.
export function makeFinalPass({ sharpen = 0.35 } = {}) {
  const pass = new OutputPass();
  const u = pass.uniforms;
  Object.assign(u, {
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    uSharpen: { value: sharpen },
    uSat: { value: 1.06 },
    uContrast: { value: 0.18 },
    uVignette: { value: 0.22 },
    uTint: { value: new THREE.Color(1, 1, 1) },
  });
  const m = pass.material;
  m.fragmentShader = m.fragmentShader
    .replace('varying vec2 vUv;', `varying vec2 vUv;
      uniform vec2 uTexel; uniform float uSharpen; uniform float uSat; uniform float uContrast; uniform float uVignette; uniform vec3 uTint;
      vec3 tmC( vec3 x ) { return x / ( 1.0 + x ); }
      vec3 tmI( vec3 x ) { return x / max( vec3( 1e-3 ), 1.0 - x ); }`)
    .replace('gl_FragColor = texture2D( tDiffuse, vUv );', `gl_FragColor = texture2D( tDiffuse, vUv );
      if ( uSharpen > 0.0 ) {
        vec3 c = tmC( max( gl_FragColor.rgb, 0.0 ) );
        vec3 n1 = tmC( max( texture2D( tDiffuse, vUv + vec2( uTexel.x, 0.0 ) ).rgb, 0.0 ) );
        vec3 n2 = tmC( max( texture2D( tDiffuse, vUv - vec2( uTexel.x, 0.0 ) ).rgb, 0.0 ) );
        vec3 n3 = tmC( max( texture2D( tDiffuse, vUv + vec2( 0.0, uTexel.y ) ).rgb, 0.0 ) );
        vec3 n4 = tmC( max( texture2D( tDiffuse, vUv - vec2( 0.0, uTexel.y ) ).rgb, 0.0 ) );
        vec3 mn = min( c, min( min( n1, n2 ), min( n3, n4 ) ) );
        vec3 mx = max( c, max( max( n1, n2 ), max( n3, n4 ) ) );
        // CAS-style: less sharpening where local contrast is already high (no halos on lines / bright edges)
        vec3 amp = sqrt( clamp( min( mn, 1.0 - mx ) / max( mx, 1e-3 ), 0.0, 1.0 ) );
        vec3 s = c + ( c - ( n1 + n2 + n3 + n4 ) * 0.25 ) * amp * uSharpen * 2.0;
        gl_FragColor.rgb = tmI( clamp( s, 0.0, 0.995 ) );
      }
      gl_FragColor.rgb *= uTint;`)
    .replace(/(#ifdef SRGB_TRANSFER[\s\S]*?#endif)/, `$1
      {
        vec3 g = clamp( gl_FragColor.rgb, 0.0, 1.0 );
        float l = dot( g, vec3( 0.2126, 0.7152, 0.0722 ) );
        g = max( mix( vec3( l ), g, uSat ), 0.0 );
        g = mix( g, g * g * ( 3.0 - 2.0 * g ), uContrast );
        vec2 d = vUv - 0.5;
        g *= 1.0 - uVignette * dot( d, d ) * 1.6;
        float dn = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        g += ( dn - 0.5 ) / 255.0;
        gl_FragColor.rgb = g;
      }`);
  pass.setSize = (w, h) => u.uTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  return pass;
}

// Bloom tweaks: clamp the bright-pass so the sun disc / speculars cannot flood the frame with a milky veil,
// and optionally run the whole bloom chain at reduced resolution (cheap on tablets, bloom is blurry anyway).
export function tuneBloom(bloom, { clamp = 6, scale = 1 } = {}) {
  const hp = bloom.materialHighPassFilter;
  // bright-pass with soft knee that keeps only the energy ABOVE the threshold (three's version passes the whole pixel,
  // so a bright sky / water reflection bloomed as a milky veil over the frame), clamped so the sun disc cannot explode
  bloom.highPassUniforms.uClamp = { value: clamp };
  hp.fragmentShader = `
    uniform sampler2D tDiffuse; uniform float luminosityThreshold; uniform float uClamp; varying vec2 vUv;
    void main() {
      vec3 c = texture2D( tDiffuse, vUv ).rgb;
      float v = max( max( c.r, c.g ), c.b );
      float knee = luminosityThreshold * 0.5;
      float soft = clamp( v - luminosityThreshold + knee, 0.0, 2.0 * knee );
      soft = soft * soft / ( 4.0 * knee + 1e-4 );
      float w = max( soft, v - luminosityThreshold ) / max( v, 1e-4 );
      gl_FragColor = vec4( min( c * w, vec3( uClamp ) ), 1.0 );
    }`;
  hp.needsUpdate = true;
  if (scale !== 1) {
    const base = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => base(Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale)));
  }
  return bloom;
}

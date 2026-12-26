import * as THREE from 'three';

const { lights_physical_pars_fragment: physical, lights_fragment_end: end } = THREE.ShaderChunk;
const PHYSICAL = '#include <lights_physical_pars_fragment>';
const OPTIONAL = /#ifdef (?:IOR|USE_(?:DIFFUSE_ROUGHNESS|RETROREFLECTION|CLEARCOAT|IRIDESCENCE|SHEEN|TRANSMISSION|ANISOTROPY))\s+[^#]*(?:#else([^#]*))?#endif/g;

const ggx = 'vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material';
const specular = 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material';
const scatter = 'computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScattering, multiScattering );';
const SHARED = [
  [`${ggx} )`, `${ggx}, const in float dotNL, out float dotVH )`],
  ['float dotNL = saturate( dot( normal, lightDir ) );', ''],
  ['float dotVH = saturate( dot( viewDir, halfDir ) );', 'dotVH = saturate( dot( viewDir, halfDir ) );'],
  [`${specular} );`, `float dotVH;\n${specular}, dotNL, dotVH );`],
  ['vec3 halfDir = normalize( directLight.direction + geometryViewDir );', ''],
  ['float dotVH = saturate( dot( geometryViewDir, halfDir ) );', ''],
  ['void RE_IndirectDiffuse_Physical(', 'vec3 singleScatteringDielectric, multiScatteringDielectric;\nvoid RE_IndirectDiffuse_Physical('],
  [scatter, `${scatter}\nsingleScatteringDielectric = singleScattering;\nmultiScatteringDielectric = multiScattering;`],
  ['vec3 singleScatteringDielectric = vec3( 0.0 );', ''],
  ['vec3 multiScatteringDielectric = vec3( 0.0 );', ''],
  ['computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScatteringDielectric, multiScatteringDielectric );', ''],
] as const;

export function standardLights(chunk: string, ending: string): string {
  if (THREE.REVISION !== '187' || !/RE_IndirectDiffuse\( irradiance,[^;]+;\s*#endif\s*#if defined\( RE_IndirectSpecular \)\s*RE_IndirectSpecular\( radiance,/.test(ending)) return PHYSICAL;
  let source = chunk
    .replace(/vec2 LTC_Uv\([\s\S]*?(?=#ifdef USE_IRIDESCENCE\s+void computeMultiscatteringIridescence)/, '')
    .replace(/#if NUM_RECT_AREA_LIGHTS > 0[\s\S]*?(?=void RE_Direct_Physical\()/, '')
    .replace(/\/{2}.*/g, '')
    .replace(OPTIONAL, '$1');
  if (source.includes('#if') || source.includes('#else') || source.includes('#endif')) return PHYSICAL;
  for (const [from, to] of SHARED) {
    const at = source.indexOf(from);
    if (at < 0 || at !== source.lastIndexOf(from)) return PHYSICAL;
    source = source.replace(from, to);
  }
  return source.replace(/\n\s*\n/g, '\n');
}

const standard = standardLights(physical, end);

export function shareFinishLight(shader: THREE.WebGLProgramParameters): void {
  if (shader.shaderType !== 'MeshStandardMaterial' || shader.numRectAreaLights !== 0 || Object.keys(shader.defines ?? {}).some((key) => key !== 'STANDARD')) return;
  if (shader.clearcoat || shader.diffuseRoughness || shader.anisotropy || shader.iridescence || shader.retroreflection || shader.sheen || shader.transmission || shader.dispersion) return;
  if (THREE.ShaderChunk.lights_physical_pars_fragment !== physical || THREE.ShaderChunk.lights_fragment_end !== end || !shader.fragmentShader.includes('#include <lights_fragment_end>')) return;
  shader.fragmentShader = shader.fragmentShader.replace(PHYSICAL, standard);
}

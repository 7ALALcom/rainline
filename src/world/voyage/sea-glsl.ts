export const MOTTLE_GLSL = `
uniform sampler2D tMottle;
vec3 mottle(vec2 at){ return texture2D(tMottle, at).rgb; }
vec3 mottled(vec3 at){ return texture2D(tMottle, at.xz + at.y * vec2(0.37, 0.61)).rgb; }
`;

export const THREE_WAY_GLSL = `
vec3 threeShares(vec3 facing, float sharp){
  vec3 share = pow(max(abs(facing), 0.0001), vec3(sharp));
  return share / (share.x + share.y + share.z);
}
vec4 threeWay(sampler2D sheet, vec3 at, vec3 share){
  return texture2D(sheet, at.zy) * share.x + texture2D(sheet, at.xz) * share.y + texture2D(sheet, at.xy) * share.z;
}
vec3 threeBump(sampler2D sheet, vec3 at, vec3 share, float strength){
  vec2 x = texture2D(sheet, at.zy).xy * 2.0 - 1.0, y = texture2D(sheet, at.xz).xy * 2.0 - 1.0, z = texture2D(sheet, at.xy).xy * 2.0 - 1.0;
  return (vec3(0.0, -x.y, x.x) * share.x + vec3(y.x, 0.0, -y.y) * share.y + vec3(z.x, -z.y, 0.0) * share.z) * strength;
}
vec3 facingWorld(vec3 seen){ return normalize((vec4(seen, 0.0) * viewMatrix).xyz); }
vec3 facingView(vec3 world){ return normalize((viewMatrix * vec4(world, 0.0)).xyz); }
`;

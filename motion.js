const zh = document.documentElement.lang === "zh-Hans";
const $ = (s) => document.querySelector(s);
let canvas = $("canvas"),
  draw;
try {
  const gl = canvas.getContext("webgl", { antialias: !matchMedia("(pointer:coarse)").matches });
  if (gl && gl.getExtension("OES_standard_derivatives")) draw = sculpture(gl);
} catch (error) {
  console.warn(error);
}
if (!draw) {
  const flat = canvas.cloneNode();
  canvas.replaceWith(flat);
  canvas = flat;
  draw = fallback(canvas.getContext("2d"));
}
const play = $("#play"),
  menu = $("#menu");
function toggleMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  menu.textContent = zh ? (open ? "关闭 −" : "菜单 +") : (open ? "Close −" : "Menu +");
}
menu.onclick = () => toggleMenu(menu.getAttribute("aria-expanded") !== "true");
$("nav").onclick = () => toggleMenu(false);
addEventListener("keydown", (e) => {
  if (e.key === "Escape") toggleMenu(false);
});
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches,
  spin = 0,
  drag = null,
  progress = 0,
  last = 0,
  frame;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => x * x * (3 - 2 * x);
function schedule() {
  if (!frame) frame = requestAnimationFrame(update);
}
function motion(stop) {
  paused = stop;
  document.body.classList.toggle("paused", stop);
  play.textContent = stop ? "▶" : "Ⅱ";
  play.setAttribute("aria-label", zh ? (stop ? "播放动画" : "暂停动画") : (stop ? "Play motion" : "Pause motion"));
  schedule();
}
play.onclick = () => motion(!paused);
reduced.onchange = () => motion(reduced.matches);
canvas.onpointerdown = (e) => {
  drag = e.clientX;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (drag === null) return;
  spin += (e.clientX - drag) * 0.009;
  drag = e.clientX;
  schedule();
};
canvas.onlostpointercapture = () => (drag = null);
canvas.onkeydown = (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    spin += e.key === "ArrowLeft" ? -0.2 : 0.2;
    schedule();
  }
};

// Each fin has two broad faces, narrow bevels and a polished outer edge.
function sculpture(gl) {
  const program = gl.createProgram();
  function shader(kind, source) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  shader(
    gl.VERTEX_SHADER,
    `
 attribute vec3 param;
 uniform float phase,travel;
 varying vec3 vPos;
 varying float rim;
 mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
 void main(){
 float a=param.x;
 float u=param.y;
 float t=param.z;
 float k=sin(travel*1.5707963);
 float z=cos(travel*1.5707963);
 vec2 profile=vec2(cos(u),sin(u));
 profile=sign(profile)*pow(abs(profile),vec2(.43))*vec2(.315,.199);
 profile*=1.-.045*max(0.,(abs(t)-.72)/.28);
 profile=rot(a*(1.+k)+phase)*profile;
 vec3 p=vec3(.555+profile.x,.013*t,profile.y+.116*sin(3.*a+phase));
 p.xy=rot(a)*p.xy;
 p.xz=rot(.66*z+.22*sin(phase)+travel*3.14159)*p.xz;
 p.yz=rot(-.39+.67*k)*p.yz;
 p.xy=rot(.65+phase*.27+travel*1.6)*p.xy;
 rim=abs(t);vPos=p;
 gl_Position=vec4(p.xy*1.04,-p.z*.6,1.-p.z*.16);
 }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
 #extension GL_OES_standard_derivatives : enable
 precision highp float;
 varying vec3 vPos;
 varying float rim;
 void main(){
 vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos)));
 vec3 r=reflect(vec3(0.,0.,-1.),n);
 float light=dot(r,normalize(vec3(-.45,.8,.4)));
 float band=pow(max(0.,1.-abs(light-.52)),10.);
 float spec=pow(max(0.,light),12.)+band*.65;
 float edge=pow(1.-abs(n.z),2.);
 float f=clamp(.5+.5*n.y,0.,1.);
 vec3 blue=mix(vec3(.008,.026,.115),vec3(.055,.27,1.),f);
 vec3 c=blue*(.38+rim*.38+edge*.55)+vec3(.24,.53,1.)*spec;
 c+=vec3(.68,.84,1.)*pow(max(0.,spec),3.);
 c+=vec3(.10,.22,.43)*smoothstep(.87,1.,rim);
 c*=.82+.29*vPos.z;
 gl_FragColor=vec4(c,1.);
 }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const points = [],
    indices = [],
    count = 112,
    sides = matchMedia("(pointer:coarse)").matches ? 24 : 40;
  for (let i = 0; i < count; i++) {
    const a = (i * 2 * Math.PI) / count;
    const start = points.length / 3;
    for (const t of [-1, -0.72, 0.72, 1]) {
      for (let j = 0; j < sides; j++)
        points.push(a, (j * 2 * Math.PI) / sides, t);
    }
    for (let j = 0; j < sides; j++) {
      const x = start + j,
        y = start + ((j + 1) % sides);
      for (let row = 0; row < 3; row++) {
        const b = x + row * sides,
          c = y + row * sides;
        indices.push(b, c, b + sides, c, c + sides, b + sides);
      }
      const d = 3 * sides;
      if (j > 0 && j < sides - 1)
        indices.push(start, x, y, start + d, y + d, x + d);
    }
  }
  function upload(type, data) {
    gl.bindBuffer(type, gl.createBuffer());
    gl.bufferData(type, data, gl.STATIC_DRAW);
  }
  upload(gl.ARRAY_BUFFER, new Float32Array(points));
  upload(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
  const loc = gl.getAttribLocation(program, "param");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  const phase = gl.getUniformLocation(program, "phase"),
    travel = gl.getUniformLocation(program, "travel");
  gl.enable(gl.DEPTH_TEST);
  return (angle, p) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(phase, angle);
    gl.uniform1f(travel, p);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  };
}
function fallback(ctx) {
  return (angle, p) => {
    const r = canvas.width / 2;
    ctx.setTransform(r, 0, 0, r, r, r);
    ctx.clearRect(-1, -1, 2, 2);
    for (let j = 0; j < 104; j++) {
      const a = (j * Math.PI) / 52 + p;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0.58, 0);
      ctx.rotate(angle + a * 2 + p);
      ctx.strokeStyle =
        "hsl(222,100%," + (53 + 26 * Math.cos(a * 3 + angle)) + "%)";
      ctx.lineWidth = 0.008;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.32, 0.17, 0, 0, 7);
      ctx.stroke();
      ctx.restore();
    }
  };
}
let lastScroll = -1;
function update(now) {
  frame = 0;
  const mobile = innerWidth <= 850;
  if (mobile && !paused && drag === null && now - last < (scrollY === lastScroll ? 30 : 15)) {
    schedule();
    return;
  }
  lastScroll = scrollY;
  const rect = $(".stage").getBoundingClientRect();
  const height = $(".hero").offsetHeight;
  if (rect.bottom <= 0 || rect.top > innerHeight) {
    $("#portfolio").style.clipPath = "none";
    last = now;
    return;
  }
  const p = Math.min(2, Math.max(0, -rect.top / height));
  const s = ease(clamp((p - 0.15) / 0.7)) + ease(clamp((p - 1.15) / 0.7));
  const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, mobile ? 1.15 : 1.6));
  if (canvas.width !== size) canvas.width = canvas.height = size;
  if (!paused && drag === null) spin += Math.min(50, now - last) * 0.00022;
  last = now;
  progress = paused ? Math.round(s) : s;
  canvas.style.left = mobile
    ? "50%"
    : 50 + 20 * Math.cos(progress * Math.PI) + "%";
  for (const copy of document.querySelectorAll(".chapter .copy")) {
    const distance =
      copy.parentElement.getBoundingClientRect().top / innerHeight;
    const entering = ease(clamp(distance * 1.4));
    copy.style.transform = paused
      ? "none"
      : "translateY(" + entering * 75 + "px)";
    copy.style.opacity = paused ? 1 : 1 - entering;
  }
  const fade = Math.pow(Math.sin(s * Math.PI), 2);
  if (!paused && !mobile) {
    const reveal = clamp(
      (innerHeight - $("#portfolio").getBoundingClientRect().top) / innerHeight,
    );
    $("#portfolio").style.clipPath =
      "inset(0 " + 8 * (1 - ease(clamp(reveal * 1.7))) + "% 0)";
  } else $("#portfolio").style.clipPath = "none";
  canvas.style.opacity = 1 - fade * (mobile || paused ? 0.88 : 0.48);
  if (mobile)
    canvas.style.top =
      height * 0.742 -
      Math.max(0, height - innerHeight) *
        clamp((-rect.top % height) / Math.max(1, height - innerHeight)) *
        (1 - ease(clamp(((-rect.top % height) / height - 0.3) * 3))) +
      "px";
  else canvas.style.top = "50%";
  draw(spin + 0.65, progress);
  if (!paused) schedule();
}
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", schedule);
motion(paused);

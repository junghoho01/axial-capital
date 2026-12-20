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
  last = 0,
  frame;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => x * x * (3 - 2 * x);
function schedule() {
  if (!frame) frame = requestAnimationFrame(update);
}
function motion(stop) {
  paused = stop;
  dirty = true;
  document.body.classList.toggle("paused", stop);
  document.body.classList.toggle("moving", !stop);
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
 uniform float phase, travel, flight;
 uniform vec4 lens;
 varying vec3 vPos;
 varying float rim;
 mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
 void main(){
   float a=param.x;
   float u=param.y;
   float t=param.z;
   float i=floor(a*112./6.2831853+.5);
   float row=i/111.;
   vec2 shape=vec2(cos(u),sin(u));
   shape=sign(shape)*pow(abs(shape),vec2(.43));
   shape*=1.-.045*max(0.,(abs(t)-.72)/.28);

   // Straighten the torus toward the viewer, then stretch its blades in depth.
   float open=smoothstep(0.,.40,travel);
   vec2 profile=rot(a+phase)*(shape*vec2(.315,.199));
   vec3 p=vec3(.555+mix(profile.x,shape.x*.425,open),mix(.013,.006,open)*t,
          mix(profile.y+.116*sin(3.*a+phase),shape.y*1.25,open));
   p.xy=rot(a+open*(.14*p.z+.49*shape.x))*p.xy;
   p.xz=rot((.66+.22*sin(phase))*(1.-open))*p.xz;
   p.yz=rot(-.39*(1.-open))*p.yz;
   p.xy=rot(.65+phase*.27+travel*3.4)*p.xy;

   // Unwind the spiral from the bottom up into a twisted tower.
   float unwind=smoothstep(.58+.10*row,.91+.09*row,travel);
   vec3 tower=vec3(shape.x*.54,(row-.5)*1.61+.005*t,shape.y*.21);
   tower.xz=rot(row*5.6+phase*1.4+travel*2.)*tower.xz;
   tower.yz=rot(.32)*tower.yz;
   tower.xy=rot(-.42)*tower.xy;
   tower*=.88;
   p=mix(p,tower,unwind);

   // Slice the three strokes of #mark in its original 48 x 40 coordinates.
   float group=step(48.,i)+step(88.,i);
   float y;
   vec2 bounds;
   float j=i+.5-.37*t;
   if(i<48.){
     y=1.+j*38./48.;
     bounds=vec2(0.,9.)+.5*(39.-y);
   }else if(i<88.){
     y=6.+(j-48.)*33./40.;
     bounds=vec2(14.,23.)+.5*(39.-y);
     bounds.y=min(bounds.y,30.5+.5*(y-6.));
   }else{
     y=20.+(j-88.)*19./24.;
     bounds=37.+vec2(-9.,10.)*(y-20.)/19.;
   }
   float x=mix(bounds.x,bounds.y,.5+.5*shape.x);
   vec3 mark=vec3((x-23.5)*.036,(20.-y)*.036,.135*shape.y);
   mark.xz=rot(.32*sin(phase))*mark.xz;
   mark.yz=rot(.12+.07*cos(phase))*mark.yz;
   float lock=smoothstep(1.+.11*group,1.73+.11*group+.05*row,travel);
   p=mix(p,mark,lock);
   p+=4.*lock*(1.-lock)*vec3((group-1.)*.30,.22*sin(a*2.),.48*cos(a));
   rim=abs(t);
   vPos=p;
   float w=1.-p.z*mix(.16,.32,flight);
   gl_Position=vec4(p.xy*lens.xy+lens.zw*w,-p.z*.4,w);
 }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
 #extension GL_OES_standard_derivatives : enable
 precision highp float;
 uniform float travel, flight, phase;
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
 // A narrow reflection travels across the metal as the pieces settle.
 float stripe=vPos.x-.42*vPos.y+.24*vPos.z;
 float sweep=1.4-3.2*(travel-1.5)+.25*sin(phase*2.);
 c+=vec3(.34,.63,1.)*smoothstep(.64,1.,rim)*
    (flight*.4+smoothstep(1.3,1.9,travel)*(.36+.85*exp(-22.*pow(abs(stripe-sweep),2.))));
 float towerLight=1.-smoothstep(0.,.42,abs(travel-1.));
 c+=towerLight*vec3(.46,.76,1.)*smoothstep(.85,1.,rim)*
    (.19+.66*pow(max(0.,cos(6.*vPos.y+phase*2.+3.*vPos.x)),12.));
 c+=vec3(.025,.10,.28)*flight*(1.-smoothstep(-1.25,-.35,vPos.z));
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
    travel = gl.getUniformLocation(program, "travel"),
    flight = gl.getUniformLocation(program, "flight"),
    lens = gl.getUniformLocation(program, "lens");
  gl.enable(gl.DEPTH_TEST);
  return (angle, p, fly, x, y, size, w, h) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(phase, angle);
    gl.uniform1f(travel, p);
    gl.uniform1f(flight, fly);
    gl.uniform4f(lens, size / w, size / h, 2 * x / w - 1, 1 - 2 * y / h);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  };
}
function fallback(ctx) {
  return (angle, p, fly, x, y, size, w, h) => {
    const r = size / 2;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(x, y);
    ctx.scale(r, r);
    for (let i = 0; i < 112; i++) {
      const a = i * Math.PI / 56;
      const row = i / 111;
      const tower = ease(clamp((p - .52 - .14 * row) / .34));
      const lock = ease(clamp((p - 1 - .16 * row) / .84));
      const turn = a + p * 3.4 + angle * .27;
      const twist = row * 5.6 + angle * 1.4 + p * 2;
      const v = i < 48 ? 1 + (i + .5) * 38 / 48 :
        i < 88 ? 6 + (i - 47.5) * 33 / 40 : 20 + (i - 87.5) * 19 / 24;
      const left = i < 48 ? (39 - v) / 2 :
        i < 88 ? 14 + (39 - v) / 2 : 28 + (39 - v) * 9 / 19;
      const right = i < 48 ? left + 9 :
        i < 88 ? Math.min(left + 9, 30.5 + (v - 6) / 2) : 37 + (v - 20) * 10 / 19;
      ctx.save();
      ctx.translate(
        (1 - lock) * ((1 - tower) * .58 * Math.cos(turn) + tower * (row - .5) * .76) + lock * (left + right - 47) * .018,
        (1 - lock) * ((1 - tower) * .58 * Math.sin(turn) - tower * (row - .5) * 1.4) + lock * (v - 20) * .036,
      );
      ctx.rotate((1 - lock) * ((1 - tower) * (turn + (1 - fly) * (angle + a)) + tower * .49));
      ctx.strokeStyle = "hsl(222,100%," + (56 + 23 * Math.cos(a * 3 + angle)) + "%)";
      ctx.lineWidth = .008 + .01 * lock;
      ctx.beginPath();
      ctx.ellipse(0, 0,
        (1 - lock) * ((1 - tower) * (.32 + .11 * fly) + tower * (.17 + .35 * Math.abs(Math.cos(twist)))) + lock * (right - left) * .018,
        (1 - lock) * ((1 - tower) * .17 + tower * .03) + lock * .001, 0, 0, 7);
      ctx.stroke();
      ctx.restore();
    }
  };
}
const art = $("#art"), firm = $("#firm"), strategy = $("#strategy");
const chapters = document.querySelectorAll(".chapter .copy");
const portfolio = $("#portfolio"), core = $(".core"), controls = $(".base");
let lastScroll = -1, dirty = true, view;
function invalidate() {
  dirty = true;
  schedule();
}
function update(now) {
  frame = 0;
  const mobile = innerWidth <= 850;
  if (mobile && !paused && drag === null && now - last < (scrollY === lastScroll ? 30 : 15)) {
    schedule();
    return;
  }
  // Only the shader needs updating during idle rotation.
  if (dirty || lastScroll !== scrollY) {
    lastScroll = scrollY;
    dirty = false;
    view = layout(mobile);
  }
  if (view) {
    if (!paused && drag === null) spin += Math.min(50, now - last) * .00022;
    draw(spin + .65, ...view);
    if (!paused) schedule();
  }
  last = now;
}
function layout(mobile) {
  const rect = $(".stage").getBoundingClientRect();
  if (rect.bottom <= 0 || rect.top > innerHeight) {
    portfolio.style.clipPath = "none";
    return;
  }

  // Actual section offsets keep anchor links, the two languages and short screens in sync.
  const w = art.clientWidth, h = art.clientHeight;
  const scroll = -rect.top;
  const first = firm.offsetTop, second = strategy.offsetTop;
  const overflow = Math.max(0, h - innerHeight);
  const p = clamp((scroll - overflow) / (first - overflow))
    + clamp((scroll - first - overflow) / (second - first - overflow));
  const s = ease(clamp((p - .08) / .84)) + ease(clamp((p - 1.12) / .76));
  const progress = paused ? Math.round(s) : s;
  const fly = ease(clamp(1 - Math.abs(progress - .5) / .39));
  const crossing = ease(clamp(1 - Math.abs(progress - 1.5) / .5));
  const base = mobile ? Math.min(.94 * w, 390, .44 * h) : Math.min(.55 * w, .88 * h);
  const center = paused ? 0 : ease(clamp((p - .02) / .31)) - ease(clamp((p - .66) / .23))
    + ease(clamp((p - 1.02) / .31)) - ease(clamp((p - 1.61) / .24));
  const size = base * (1.04 + (mobile ? -.25 : .1) * crossing) + fly * (1.14 * Math.hypot(w, h) - base);
  const x = w * (mobile ? .5 : .5 + .2 * Math.cos(progress * Math.PI));
  // A short viewport must pan through the whole chapter before the next flight.
  // The sticky container itself scrolls away with the last chapter.
  const local = scroll < first ? scroll : scroll - first;
  const lift = scroll >= second ? 0 : Math.min(overflow, Math.max(0, local));
  const arriving = p % 1 > .5;
  const restingY = h * (mobile ? .755 : .5) - (arriving ? 0 : lift);
  const y = restingY * (1 - center) + (h - overflow) * .5 * center;
  const ratio = Math.min(devicePixelRatio, mobile ? 1.2 : 1.6,
    Math.sqrt((mobile ? 900000 : 2800000) / (w * h)));
  const width = Math.round(w * ratio), height = Math.round(h * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  art.style.setProperty("--x", x + "px");
  art.style.setProperty("--y", y + "px");

  core.style.opacity = ease(clamp(1 - Math.abs(progress - .5) / .09));
  const showControls = paused ? 1 : 1 - ease(clamp((p - .05) / (overflow ? .26 : .12)));
  controls.style.setProperty("--controls", showControls);
  controls.style.setProperty("--visible", showControls === 0 ? "hidden" : "visible");

  // On narrow screens reveal text above the sculpture once it has moved down.
  for (const [index, copy] of chapters.entries()) {
    const top = (index ? second : first) - scroll;
    const distance = Math.max(0, top) / innerHeight;
    const entering = ease(clamp(mobile ? (distance - .01) * 4.8 : distance * 1.4));
    const offset = mobile && entering < 1 ? -Math.max(0, top) + entering * 20 : entering * 75;
    copy.style.transform = paused ? "none" : "translateY(" + offset + "px)";
    copy.style.opacity = paused ? 1 : 1 - entering;
  }
  if (!paused && !mobile) {
    const reveal = clamp((innerHeight - rect.bottom) / innerHeight);
    portfolio.style.clipPath = "inset(0 " + 8 * (1 - ease(clamp(reveal * 1.7))) + "% 0)";
  } else portfolio.style.clipPath = "none";
  return [progress, fly, x, y, size, w, h];
}
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", invalidate);
new ResizeObserver(invalidate).observe($(".stage"));
motion(paused);

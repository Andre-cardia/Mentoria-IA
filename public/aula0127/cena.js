// A mesma cena é percorrida pela rolagem na página e pela câmera na abertura do filme.
import * as T from './lib/three-170.min.mjs';

const PI = Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = T.MathUtils.lerp;
const azul = 0x68adff;
const cobre = 0xff8837;
const noite = 0x0a1c3b;
const metal = 0x48648f;

function grupo(pai, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  pai.add(g);
  return g;
}

const basico = cor => new T.MeshBasicMaterial({ color: cor });
const padrao = cor => new T.MeshPhongMaterial({ color: cor, specular: 0x99baff, shininess: 40 });
function componente(pai, geo, x, y, z, cor, opacidade = .45) {
  const malha = new T.Mesh(geo, cor.isMaterial ? cor : padrao(cor));
  malha.position.set(x, y, z);
  if (opacidade) {
    const linhas = new T.LineSegments(new T.EdgesGeometry(geo, 22),
      new T.LineBasicMaterial({ color: 0xa8ceff, transparent: true, opacity: opacidade }));
    malha.add(linhas);
  }
  pai.add(malha);
  return malha;
}

function bloco(pai, x, y, z, l, a, p, cor, borda) {
  return componente(pai, new T.BoxGeometry(l, a, p), x, y, z, cor, borda);
}

// Uma única chamada à GPU para componentes repetidos (células, LEDs, dissipadores).
function serie(pai, itens, cor) {
  const malha = new T.InstancedMesh(new T.BoxGeometry(), cor.isMaterial ? cor : padrao(cor), itens.length);
  const m = new T.Matrix4();
  itens.forEach(([x, y, z, l, a, p], i) => malha.setMatrixAt(i, m.makeScale(l, a, p).setPosition(x, y, z)));
  pai.add(malha);
}

function curva(pai, pontos, color = azul, opacity = .55) {
  const geo = new T.BufferGeometry().setFromPoints(pontos);
  pai.add(new T.Line(geo, new T.LineBasicMaterial({ color, opacity, transparent: true })));
}

function satelite(cena) {
  const nave = grupo(cena);
  const corpo = grupo(nave);
  bloco(corpo, 0, 0, 0, 1.58, 1.56, 1.78, noite, .9);
  for (const s of [-1, 1]) {
    bloco(corpo, 0, s*.82, 0, 1.65, .09, 1.85, metal);
    bloco(corpo, s*.85, 0, 0, .13, 1.45, 1.84, 0x152f5b);
    bloco(corpo, s*1.14, 0, 0, .6, .16, .24, metal);
    for (const z of [-.83, .83]) {
      bloco(corpo, s*.83, 0, z, .16, 1.74, .12, metal);
      bloco(corpo, 0, s*.72, z, 1.6, .06, .15, metal);
    }
    const aile = grupo(nave, s*1.23, 0, 0);
    aile.rotation.x = -.24;
    const celulas = [], fios = [], juntas = [];
    for (let i = 0; i < 3; i++) {
      const x = s * (.76 + i*1.55);
      bloco(aile, x, 0, 0, 1.51, 1.83, .068, 0x0c2d62, .92);
      for (let j = 0; j < 7; j++) {
        for (let k = 0; k < 8; k++) celulas.push([x + (j-3)*.204, (k-3.5)*.212, .04, .196, .201, .014]);
      }
      for (let k = 0; k < 15; k++) fios.push([x+(k-7)*.102, 0, .051, .004, 1.73, .005]);
      for (const a of [-1,1]) {
        juntas.push([x, a*.895, 0, 1.5, .033, .085]);
        for (const b of [-1,1]) juntas.push([x+b*.753, a*.61, .046, .075, .12, .06]);
      }
    }
    serie(aile, celulas, new T.MeshPhongMaterial({ color:0x0b1d42, specular:0x152e58, shininess:22 }));
    serie(aile, fios, basico(0x3263a3));
    serie(aile, juntas, metal);
  }
  const tubos = [[.90,.75,.14,metal],[1.02,.68,.18,noite],[1.44,.625,.79,0x152949],
    [1.13,.65,.045,cobre],[1.77,.65,.08,metal],[1.87,.635,.09,noite],[1.93,.58,.04,metal],
    [1.97,.52,.06,0x02091d],[2.01,.43,.025,0x214781],[2.03,.375,.02,0x050914]];
  for (const [z, r, h, cor] of tubos) {
    componente(corpo, new T.CylinderGeometry(r,r,h,48),0,0,z,cor,.75).rotation.x = PI/2;
  }
  const parafusos = [];
  for (let i=0; i<24; i++) {
    const a = i*PI/12;
    parafusos.push([.55*Math.cos(a),.55*Math.sin(a),1.96,.035,.035,.025]);
    parafusos.push([.627*Math.cos(a),.627*Math.sin(a),1.46,.018,.018,.48]);
  }
  serie(corpo, parafusos, 0x9bbce0);
  bloco(corpo, 0,.95,-.24,1.2,.2,.92,0x163260);
  serie(corpo, Array.from({length:16},(_,i)=>[(i-7.5)*.07,1.08,-.24,.028,.1,.85]),metal);
  for (const lado of [-1,1]) {
    bloco(corpo,lado*.65,.72,.95,.19,.16,.25,0x243555);
    bloco(corpo,lado*.65,.72,1.09,.09,.06,.04,basico(cobre),0);
  }
  return nave;
}

function servidores(cena) {
  const racks = grupo(cena);
  const barras = [], trilhos = [], leds = [], atividade = [];
  for (let i=0; i<5; i++) {
    const x = (i-2)*1.5;
    const z = i===2 ? .9 : -.25;
    bloco(racks,x,0,z,1.38,4.5,1.86,noite,.86);
    for (let j=0; j<19; j++) {
      const y = (j-9)*.22;
      barras.push([x,y,z+.96,1.26,.18,.07]);
      trilhos.push([x,y-.095,z+1,1.28,.013,.018]);
      for(let k=0;k<11;k++) leds.push([x-.31+k*.068,y,z+1.01,.022,.058,.017]);
      (j%3===i%3 ? atividade : leds).push([x-.53,y,z+1.012,.065,.032,.014]);
    }
  }
  serie(racks,barras,0x1b3156);
  serie(racks,trilhos,metal);
  serie(racks,leds,basico(0x5591df));
  serie(racks,atividade,basico(cobre));
  return racks;
}

function gpu(cena) {
  const placa = grupo(cena);
  bloco(placa,0,-.3,0,5.3,.15,5.3,noite,.8);
  bloco(placa,0,-.13,0,3.65,.16,3.65,0x214575);
  bloco(placa,0,.1,0,2.22,.3,2.22,metal);
  bloco(placa,0,.28,0,2.04,.07,2.04,0x112e6c);
  const trilhas = [], terminais = [], nucleos = [];
  for(let i=-8;i<=8;i++) for(let j=-8;j<=8;j++) {
    nucleos.push([i*.114,.32,j*.114,.097,.02,.097]);
  }
  serie(placa,nucleos,basico(0x488de9));
  for(let i=0;i<4;i++) {
    const lado = grupo(placa);
    lado.rotation.y = i*PI/2;
    for(let k=0;k<4;k++) bloco(lado,(k-1.5)*.59,.11,1.47,.48,.29,.43,0x0c1323);
    for(let k=0;k<30;k++) {
      const pos = (k-14.5)*.15;
      const l = .27+.12*(k%4);
      trilhas.push([pos,-.21,2.59-l/2,.018,.022,l]);
      terminais.push([pos,-.415,2.59,.081,.07,.077]);
    }
    serie(lado,trilhas,basico(azul));
    serie(lado,terminais,basico(0xba7639));
    trilhas.length = terminais.length = 0;
  }
  const tampa = grupo(placa);
  bloco(tampa,0,0,0,2.28,.13,2.28,0x0c1c38,.9);
  bloco(tampa,0,.08,0,2,.04,2,0x183966);
  const selo = document.createElement('canvas');
  selo.width=512; selo.height=512;
  const ctx=selo.getContext('2d');
  ctx.fillStyle='#a9d4ff';
  ctx.font='bold 121px Arial';ctx.textAlign='center';ctx.fillText('GPU',256,300);
  const label = new T.MeshBasicMaterial({map:new T.CanvasTexture(selo),transparent:true});
  componente(tampa,new T.PlaneGeometry(2,2),0,.11,0,label,0).rotation.x=-PI/2;
  placa.userData.tampa=tampa;
  return placa;
}

function sistema(cena, agentes) {
  const g=grupo(cena);
  const n=agentes ? 6 : 3;
  const ponto=(pai, r, c) => componente(pai, new T.IcosahedronGeometry(r,1),0,0,0,c,.78);
  const pulsos=[];
  for(let i=0;i<n;i++) {
    const pontoBase=grupo(g);
    pontoBase.rotation.y=i*2*PI/n;
    const raio=agentes ? 3.04 : 2.76;
    if(agentes) {
      ponto(pontoBase,.5,0x194783).position.x=raio;
      const caminho=new T.QuadraticBezierCurve3(new T.Vector3(0,0,0),new T.Vector3(raio*.57,1.4,0), new T.Vector3(raio,0,0));
      curva(pontoBase,caminho.getPoints(42));
      const pulso=ponto(pontoBase,.072,basico(cobre));
      pulsos.push({caminho,pulso});
    } else {
      pontoBase.rotation.x=1.2;
      componente(pontoBase,new T.TorusGeometry(raio,.03,8,108),0,0,0,basico(azul),0);
      for(let j=0;j<4;j++) {
        const p=grupo(pontoBase);
        p.rotation.z=j*PI/2;
        bloco(p,raio,0,0,.31,.7,.31,j===1 ? cobre : 0x214883,.92);
      }
    }
  }
  const core=ponto(g,1.23,0x113782);
  core.material.flatShading=true;
  core.material.wireframe=true;
  ponto(g,.77,0x2959a1);
  g.userData.pulsos=pulsos;
  return g;
}

// A projeção esférica e a grade de pontos compartilham as mesmas coordenadas geográficas.
function planeta(cena) {
  const loader = new T.TextureLoader();
  const uniforms = {
    mapa:{value:loader.load('/aula0127/arte/mapa.webp')},
    luzes:{value:loader.load('/aula0127/arte/terra.webp')},
    tempo:{value:0}, detalhe:{value:0}
  };
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms,
    vertexShader:`varying vec2 pos;
      void main(){pos=(uv-.5)*2.6;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 pos;
      uniform sampler2D mapa, luzes;
      uniform float tempo, detalhe;
      void main(){
        float d=length(pos);
        vec3 blue=vec3(.32,.59,1.);
        float sun=.3+.7*max(0.,dot(normalize(pos),vec2(.5,.866)));
        if(d>1.){
          float a=(.45*exp(-32.*(d-1.))+.19*exp(-15.*(d-1.)))*sun;
          gl_FragColor=vec4(blue,a);
          return;
        }
        vec3 n=vec3(pos,sqrt(max(0.,1.-d*d)));
        float rim=pow(1.-n.z,3.);
        vec2 uv=vec2(fract(.36+atan(n.x,n.z)/6.283+tempo*.006),.46+asin(n.y)/3.142);
        vec3 earth=texture2D(mapa,uv).rgb;
        vec3 city=texture2D(luzes,uv).rgb;
        float land=smoothstep(-.12,.03,earth.g-earth.b);
        vec2 gr=uv*vec2(455.,228.);
        float r=length(fract(gr)-.5);
        float dots=(1.-smoothstep(.11,.32,r))*(1.-smoothstep(.35,1.6,fwidth(gr.x)));
        vec3 night=vec3(.003,.010,.022)+earth*.055+city*city*1.32;
        vec3 globe=vec3(.008,.021,.049)+blue*(.032+.16*land+dots*(.39+.57*land))*(.42+.58*sun);
        vec3 col=mix(night,globe,detalhe)+blue*(.46*rim+.11*pow(d,8.))*sun;
        gl_FragColor=vec4(col,1.);
      }`
  });
  const terra = new T.Mesh(new T.PlaneGeometry(2.6,2.6), material);
  terra.renderOrder=-2;
  cena.add(terra);
  return terra;
}

function estrelas(cena) {
  let seed=127;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const geo=new T.BufferGeometry(), coords=[], cores=[];
  for(let i=0;i<3600;i++) {
    coords.push((rnd()-.5)*48,(rnd()-.5)*32,-9-rnd()*12);
    const v=.03+.69*rnd()**5;
    cores.push(.78*v,.88*v,v);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(cores,3));
  const sky = new T.Points(geo,new T.PointsMaterial({size:1.6,vertexColors:true,transparent:true,opacity:.66}));
  sky.renderOrder=-3;
  cena.add(sky);
  return sky;
}

export function criarCena(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:'low-power' });
  const cena = new T.Scene(), camera = new T.OrthographicCamera(-8,8,5,-5,.1,80);
  camera.position.z=20;
  const sky = estrelas(cena);
  const terra = planeta(cena);
  const nave = satelite(cena);
  const modelos = [servidores(cena),gpu(cena),sistema(cena,false),sistema(cena,true)];
  const base=grupo(cena);
  for (const r of [2.5,3.46,3.54,4.4]) {
    curva(base,new T.EllipseCurve(0,0,r,r).getPoints(132).map(p=>new T.Vector3(p.x,0,p.y)),azul,.21);
  }
  for(let i=-2;i<=2;i++){
    curva(base,[new T.Vector3(-8,0,i*2),new T.Vector3(8,0,i*2)],azul,.09);
    curva(base,[new T.Vector3(i*2,0,-8),new T.Vector3(i*2,0,8)],azul,.09);
  }
  cena.add(new T.HemisphereLight(0xcbe1ff,0x2a4175,1.25));
  const sol=new T.DirectionalLight(0xeaf6ff,2.3);
  sol.position.set(-4,6,4);
  const contra=new T.DirectionalLight(0x438eff,3.2);
  contra.position.set(4,2,-5);
  cena.add(sol,contra);
  let w, estreito;
  function tamanho(l, a, dpr=1) {
    w=10*l/a;
    estreito=w<10;
    camera.left=-w/2;camera.right=w/2;camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr);
    renderer.setSize(l,a,false);
    sky.material.size=Math.max(1, a/485);
  }

  function quadro(p,t,mx=0,my=0,mostrarSatelite=true) {
    const primeira=smooth(p), sair=smooth(p-1), orbita=smooth(p-5);
    const detalhe=primeira*(1-sair)+orbita;
    const ratio=Math.min(w/16,1.14);
    const celular=Math.min(.71,w/10);
    const fator=estreito ? celular : ratio;
    sky.rotation.z=t*.0018+p*.075;
    sky.position.y=p*.4;
    const raio=mix(Math.max(11,w*.87),estreito ? w*.44 : Math.min(w*.31,3.98),primeira);
    terra.scale.setScalar(raio);
    terra.position.set(mix(-w*.17,0,primeira)+w*.26*orbita,
      mix(-raio + (estreito ? .58 : -2.58),estreito ? .1 : -.03,primeira)-10*sair+10*orbita,-5);
    terra.material.uniforms.tempo.value=t+p*6;
    terra.material.uniforms.detalhe.value=detalhe;
    terra.visible=sair<1 || orbita>0;
    const esconder=smooth(p*1.18);
    nave.visible=mostrarSatelite && esconder<1;
    nave.position.set(w*(estreito ? .07 : .254)+esconder*w*.32+mx*.12,
      (estreito ? 2.31 : .07)+.08*Math.sin(t*.6)+my*.08+esconder*3.1,0);
    nave.rotation.set(.26+.08*Math.cos(t*.48)+my*.14, -.55+.1*Math.sin(t*.42)+mx*.22+p*1.45, -.72+.055*Math.sin(t*.46)-p*.85,'ZXY');
    nave.scale.setScalar((estreito?Math.min(celular*.66,.34):ratio*.698)*(1-.91*esconder));
    const centro=estreito ? 0 : w*.215;
    const y=estreito ? 1.65 : .12;
    base.visible=p>1.4 && p<5.7;
    base.rotation.set(.38,t*.05+p*.33,0,'XYZ');
    base.position.set(centro,y-2.23*fator,-1);
    base.scale.setScalar(fator*smooth((p-1.4)*2.5)*(1-smooth((p-5.15)*2)));
    modelos.forEach((obj,i)=>{
      const delta=p-i-2;
      const peso=1-smooth((Math.abs(delta)-.1)/.65);
      obj.visible=peso>.003;
      if(!obj.visible)return;
      obj.position.set(centro+delta*delta*w*.34,y+delta*3.8+.085*Math.sin(t),0);
      obj.scale.setScalar(fator*peso*(estreito?.82:1));
      const ax=[.24,.61,.18,.39][i], ay=[-.57,-.52,0,0][i];
      obj.rotation.set(ax+my*.12,ay+mx*.27+delta*1.8+(i>1?t*.22:.15*Math.sin(t*.55)),i===1?-.13:0,'XYZ');
      if(i===1)obj.userData.tampa.position.y=.99+.26*Math.cos(t*1.3)+delta*.42;
      obj.userData.pulsos?.forEach(({pulso,caminho},k)=>pulso.position.copy(caminho.getPoint((t*.47+k*.27)%1)));
    });
    renderer.render(cena,camera);
  }
  return {tamanho, quadro};
}

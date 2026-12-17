const selecionar = seletor => document.querySelector(seletor);
const pagina = document.body;
const menu = selecionar('.menu');
const janela = selecionar('dialog');
const video = selecionar('video');
const trilha = selecionar('.track');
const musica = trilha.querySelector('audio');
const atalhoTrilha = selecionar('.bar .soundtrack');
const convite = selecionar('.encore');
const painel = selecionar('.window');

// A faixa inteira só é transferida depois da escolha do visitante.
let origemTrilha;
function atualizarTrilha() {
  const tocando = !musica.paused && !musica.ended;
  const retomar = musica.currentTime > 0 && !musica.ended;
  const acao = tocando ? 'Pausar' : retomar ? 'Retomar' : 'Ouvir';
  atalhoTrilha.querySelector('span').textContent = acao === 'Ouvir' ? 'Ouvir trilha' : acao;
  atalhoTrilha.setAttribute('aria-label', acao + ' trilha do filme, Titan de Scott Buckley');
  atalhoTrilha.classList.toggle('playing', tocando);
}
for (const evento of ['play', 'pause', 'ended', 'emptied']) {
  musica.addEventListener(evento, atualizarTrilha);
}
document.querySelectorAll('.listen').forEach(link => {
  link.addEventListener('click', evento => {
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    if (link === atalhoTrilha && !musica.paused) {
      musica.pause();
      return;
    }
    origemTrilha = janela.open ? atalhoTrilha : link;
    if (janela.open) {
      video.pause();
      janela.close();
    }
    if (!musica.hasAttribute('src')) {
      musica.src = link.href;
      musica.volume = 0.5;
    }
    trilha.hidden = false;
    if (link !== atalhoTrilha) musica.focus({ preventScroll: true });
    musica.play().catch(() => { /* O player nativo permite retomar. */ });
  });
});
trilha.querySelector('button').addEventListener('click', () => {
  musica.pause();
  musica.removeAttribute('src');
  musica.load();
  trilha.hidden = true;
  origemTrilha?.focus({ preventScroll: true });
});
musica.addEventListener('play', () => {
  if (janela.open) musica.pause();
});

function mostrarConvite(exibir) {
  convite.hidden = !exibir;
  video.hidden = exibir;
}

function abrirMenu(aberto) {
  pagina.classList.toggle('menu-open', aberto);
  menu.setAttribute('aria-expanded', String(aberto));
}
menu.addEventListener('click', () => abrirMenu(!pagina.classList.contains('menu-open')));
document.addEventListener('click', evento => {
  if (!menu.contains(evento.target)) abrirMenu(false);
});
document.addEventListener('keydown', evento => {
  if (evento.key === 'Escape' && pagina.classList.contains('menu-open')) {
    abrirMenu(false);
    menu.focus();
  }
});

// Escolher só ao abrir mantém o mesmo filme e o tempo de reprodução ao girar a tela.
function escolherVideo(link) {
  const { vertical, verticalLeve, mobile } = link.dataset;
  const compacto = matchMedia('(max-width: 900px)').matches;
  const economizar = navigator.connection?.saveData;
  if (vertical && compacto && matchMedia('(orientation: portrait)').matches) {
    return { src: economizar && verticalLeve ? verticalLeve : vertical, retrato: true, legendasIntegradas: true };
  }
  return {
    src: (compacto || economizar) && mobile ? mobile : link.href,
    retrato: link.hasAttribute('data-portrait'),
    legendasIntegradas: false,
  };
}

// O MP4 também funciona como link direto se não houver <dialog> ou JavaScript.
if (janela.showModal) {
  document.querySelectorAll('[data-title]').forEach(link => {
    link.addEventListener('click', evento => {
      if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
      evento.preventDefault();
      musica.pause();
      mostrarConvite(false);
      const versao = escolherVideo(link);
      painel.classList.toggle('portrait', versao.retrato);
      painel.classList.toggle('cinema', link.classList.contains('film'));
      selecionar('#video-heading').textContent = link.dataset.title;
      selecionar('.file').href = versao.legendasIntegradas ? versao.src : link.href;
      if (link.hasAttribute('data-captions') && !versao.legendasIntegradas) {
        const faixa = document.createElement('track');
        Object.assign(faixa, { default: true, kind: 'captions', label: 'Português', srclang: 'pt-BR',
          src: link.href.replace(/\.mp4$/, '.vtt') });
        video.append(faixa);
      }
      janela.showModal();
      video.src = versao.src;
      video.play().catch(() => { /* Os controles nativos continuam disponíveis. */ });
    });
  });
  video.addEventListener('ended', () => {
    if (!janela.open || !painel.classList.contains('cinema')) return;
    mostrarConvite(true);
    convite.querySelector('.listen').focus({ preventScroll: true });
  });
  selecionar('.again').addEventListener('click', () => {
    mostrarConvite(false);
    video.currentTime = 0;
    video.focus({ preventScroll: true });
    video.play().catch(() => { /* Controles nativos disponíveis. */ });
  });
  janela.addEventListener('click', evento => {
    if (evento.target === janela || evento.target.closest('.close,.primary')) janela.close();
  });
  janela.addEventListener('close', () => {
    if (janela.open) return;
    mostrarConvite(false);
    video.pause();
    video.removeAttribute('src');
    video.replaceChildren();
    video.load();
  });
}

function prepararCadastro() {
  const form = selecionar('form');
  const { nome, email, whatsapp } = form.elements;
  const botao = form.querySelector('button');
  const texto = botao.querySelector('span');
  const aviso = form.querySelector('[role="alert"]');
  const original = texto.textContent;
  function liberar() {
    botao.disabled = false;
    texto.textContent = original;
  }
  window.addEventListener('pageshow', liberar);
  form.addEventListener('input', evento => {
    evento.target.setCustomValidity('');
    aviso.textContent = '';
  });
  form.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (botao.disabled) return;
    if (nome.value.trim().length < 2) nome.setCustomValidity('Informe seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) email.setCustomValidity('Confira seu e-mail.');
    const numero = whatsapp.value.trim();
    if (!/^[+\d().\s-]+$/.test(numero) || !/^\d{10,15}$/.test(numero.replace(/\D/g, ''))) {
      whatsapp.setCustomValidity('Informe um WhatsApp com DDD, como (11) 99999-9999.');
    }
    if (!form.reportValidity()) return;
    botao.disabled = true;
    texto.textContent = 'Confirmando inscrição…';
    aviso.textContent = '';
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), 25000);
    try {
      const resposta = await fetch(form.action, {
        method: 'POST', body: new URLSearchParams(new FormData(form)),
        headers: { Accept: 'application/json' }, signal: controlador.signal,
      });
      const dados = await resposta.json();
      if (resposta.ok && dados.inscricao === 'registrada') {
        window.location.assign('/aula0127/obrigado');
        return;
      }
      if (resposta.status !== 400) throw new Error();
      aviso.textContent = 'Confira seu nome, e-mail e WhatsApp com DDD.';
    } catch {
      aviso.textContent = 'Não foi possível confirmar a inscrição. Seus dados continuam aqui. Tente novamente em instantes.';
    } finally {
      clearTimeout(limite);
      if (aviso.textContent) liberar();
    }
  });
}
prepararCadastro();

const percurso = selecionar('.flight');
const palco = selecionar('.stage');
const espaco = selecionar('.space');
const tela = selecionar('canvas');
const poster = selecionar('#poster');
const pausar = selecionar('.motion');
const cenas = [...document.querySelectorAll('.scene')];
const etapas = [...document.querySelectorAll('.steps button')];
const opcoes = [...document.querySelectorAll('.switch button')];
const movimento = matchMedia('(prefers-reduced-motion: reduce)');
let pausado = movimento.matches;
let simulacao, agendado, visivel, anterior;
let andamento = 0, posicao = 0, ultimaRolagem = 0;
let atual = -1;
let tempo = 1, x = 0, y = 0, destinoX = 0, destinoY = 0;
let horario = false, manual = false;

function mostrarData(hora) {
  horario = hora;
  selecionar('.date').classList.toggle('hour', hora);
  selecionar('.unit').textContent = hora ? 'Horário de Brasília' : 'Janeiro de 2027';
  opcoes.forEach((botao, i) => botao.setAttribute('aria-pressed', String(i === Number(hora))));
}
opcoes.forEach((botao, i) => botao.addEventListener('click', () => {
  manual = true;
  mostrarData(i === 1);
}));
setInterval(() => {
  if (!manual && !pausado && atual === 1 && visivel && !document.hidden && !janela.open) mostrarData(!horario);
}, 3400);

function selecionarEtapa(indice) {
  atual = indice;
  selecionar('.compass').classList.toggle('first', indice === 0);
  espaco.classList.toggle('globe', indice === 1);
  if (!simulacao) poster.src = '/aula0127/arte/cena-' + indice + '.webp';
  cenas.forEach((cena, i) => {
    cena.inert = i !== indice;
    cena.classList.toggle('active', i === indice);
    etapas[i].classList.toggle('past', i < indice);
    if (i === indice) etapas[i].setAttribute('aria-current', 'step');
    else etapas[i].removeAttribute('aria-current');
  });
}

function solicitarQuadro() {
  if (!agendado && simulacao && visivel && !document.hidden && !janela.open) {
    agendado = requestAnimationFrame(desenhar);
  }
}
function desenhar(agora) {
  agendado = null;
  if (!simulacao || !visivel || document.hidden || janela.open) return;
  if (!pausado) {
    const dt = Math.min(66, agora - (anterior ?? agora));
    tempo += dt / 1000;
    anterior = agora;
    x += (destinoX - x) * (1 - Math.exp(-dt / 210));
    y += (destinoY - y) * (1 - Math.exp(-dt / 210));
    // Se a pessoa parar entre dois pontos, complete só a transição visual.
    const alvo = agora - ultimaRolagem > 100 ? atual : posicao;
    andamento += (alvo - andamento) * (1 - Math.exp(-dt / 65));
    if (Math.abs(alvo - andamento) < .002) andamento = alvo;
  } else {
    andamento = atual;
  }
  simulacao.quadro(andamento, tempo, x, y);
  espaco.classList.add('rendered');
  if (!pausado) solicitarQuadro();
}

// A cena fica estável no centro de cada etapa para facilitar a leitura.
function intervalo() {
  return (percurso.offsetHeight - palco.offsetHeight) / (cenas.length - 1);
}
function acompanhar() {
  const limites = percurso.getBoundingClientRect();
  visivel = limites.bottom > 0 && limites.top < window.innerHeight;
  pagina.classList.toggle('scrolled', limites.top < -24);
  const pos = Math.max(0, Math.min(cenas.length - 1, -limites.top / intervalo()));
  const inteiro = Math.floor(pos);
  const fracao = Math.max(0, Math.min(1, (pos - inteiro - .29) / .42));
  posicao = inteiro + fracao * fracao * (3 - 2 * fracao);
  ultimaRolagem = performance.now();
  if (!visivel || Math.abs(posicao - andamento) > 1.5) andamento = posicao;
  if (atual !== Math.round(pos)) selecionarEtapa(Math.round(pos));
  solicitarQuadro();
}
function irPara(i) {
  window.scrollTo({ top: percurso.offsetTop + i * intervalo(), behavior: pausado ? 'instant' : 'smooth' });
}
etapas.forEach((botao, i) => botao.addEventListener('click', () => irPara(i)));
selecionar('.explore').addEventListener('click', () => irPara(1));

function atualizarPausa(valor) {
  pausado = valor;
  pausar.setAttribute('aria-label', pausado ? 'Retomar animação' : 'Pausar animação');
  solicitarQuadro();
}
pausar.addEventListener('click', () => atualizarPausa(!pausado));
movimento.addEventListener('change', evento => atualizarPausa(evento.matches));
atualizarPausa(pausado);
pagina.classList.add('journey');
window.addEventListener('scroll', acompanhar, { passive:true });
document.addEventListener('visibilitychange', solicitarQuadro);
janela.addEventListener('close', solicitarQuadro);
palco.addEventListener('pointermove', evento => {
  if (evento.pointerType !== 'mouse') return;
  destinoX = 2 * evento.clientX / palco.clientWidth - 1;
  destinoY = 1 - 2 * evento.clientY / palco.clientHeight;
});
function ajustarTela() {
  const {clientWidth: l, clientHeight: a} = palco;
  simulacao?.tamanho(l, a, Math.min(window.devicePixelRatio, 1.65, 2048 / l, 1800 / a));
  acompanhar();
}
window.addEventListener('resize', ajustarTela);
acompanhar();

function usarImagens() {
  simulacao = null;
  poster.src = '/aula0127/arte/cena-' + atual + '.webp';
  espaco.classList.remove('rendered');
}
async function iniciar() {
  if (!tela.getContext('webgl2', { antialias:true, alpha:true, powerPreference:'low-power' })) return;
  const { criarCena } = await import('./cena.js');
  const modelo = criarCena(tela);
  // Esperar as texturas também garante o primeiro quadro no modo de movimento reduzido.
  await Promise.all(['mapa','terra'].map(nome => {
    const img = new Image();
    img.src = '/aula0127/arte/' + nome + '.webp';
    return img.decode();
  }));
  simulacao = modelo;
  ajustarTela();
}
tela.addEventListener('webglcontextlost', usarImagens);
iniciar().catch(usarImagens);

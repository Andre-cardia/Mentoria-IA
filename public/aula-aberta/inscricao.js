const form = document.querySelector('.cadastro form');
const { nome, email, whatsapp } = form.elements;
const botao = form.querySelector('button');
const texto = botao.querySelector('span');
const aviso = form.querySelector('[role="alert"]');
const original = texto.textContent;

function validar(campo, valido, mensagem) {
  campo.setCustomValidity(valido ? '' : mensagem);
}

form.addEventListener('input', evento => {
  evento.target.setCustomValidity('');
  aviso.textContent = '';
});

form.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (botao.disabled) return;
  validar(nome, nome.value.trim().length >= 2, 'Informe seu nome.');
  validar(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()), 'Confira o endereço de e-mail.');
  const numero = whatsapp.value.trim();
  validar(whatsapp, /^[+\d().\s-]+$/.test(numero) && /^\d{10,15}$/.test(numero.replace(/\D/g, '')),
    'Informe o WhatsApp com DDD, por exemplo (11) 99999-9999.');
  if (!form.reportValidity()) return;

  botao.disabled = true;
  texto.textContent = 'Confirmando inscrição…';
  aviso.textContent = '';
  const controlador = new AbortController();
  const limite = setTimeout(() => controlador.abort(), 25000);
  try {
    const resposta = await fetch(form.action, {
      method: 'POST',
      body: new URLSearchParams(new FormData(form)),
      headers: { Accept: 'application/json' },
      signal: controlador.signal,
    });
    const dados = await resposta.json();
    if (resposta.ok && dados.inscricao === 'registrada') {
      window.location.assign('/juan/obrigado');
      return;
    }
    if (resposta.status !== 400) throw new Error();
    aviso.textContent = 'Confira seu nome, e-mail e WhatsApp com DDD.';
  } catch {
    aviso.textContent = 'Não foi possível confirmar a inscrição. Seus dados continuam aqui. Tente novamente em instantes.';
  } finally {
    clearTimeout(limite);
    if (aviso.textContent) {
      botao.disabled = false;
      texto.textContent = original;
    }
  }
});

window.addEventListener('pageshow', () => {
  botao.disabled = false;
  texto.textContent = original;
});

---
title: 'Aula aberta da Neural Hub — 17 de dezembro de 2026'
created: '2026-12-14'
status: 'Ready for Review'
type: 'feature'
---

# Aula aberta de 17 de dezembro

Como gestor responsável pelo uso de IA na empresa, quero saber como a aula aborda riscos, proteção de dados e regulação, inscrever-me e acessar o grupo de WhatsApp pelo convite na confirmação.

## Escopo

Aula aberta em 17/12/2026, quinta-feira, às 19h de Brasília. O título escolhido pelo organizador é “O Colapso da Previsibilidade da IA: Como Proteger Empresas de Riscos que Ainda Não Sabemos Dimensionar?”. A pergunta complementa o título na abertura. O encontro com o Dr. Juan Pablo Boeira trata de governança, exposição de dados pessoais, multas previstas na LGPD e propostas do Marco Legal da IA. O cenário hipotético de seleção de candidatos aproxima essas questões das decisões de executivos, RH, Jurídico e Segurança da Informação.

Usar a planilha identificada em [inscricoes.gs](../../scripts/aulao/inscricoes.gs). A inscrição anterior verifica o e-mail em toda a aba, por isso a nova aula precisa distinguir os participantes por edição. Preservar o fluxo de [inscrição do aulão](../../api/aulao-inscricao.js) e os registros anteriores. Usar o grupo indicado em [obrigado.html](../../public/aulao/obrigado.html) salvo se o responsável fornecer outro convite.

## Critérios de aceite

- [x] A página `/juan` apresenta o tema, o que o participante aprenderá e uma chamada destacada para inscrição em celular e desktop. Mostrar data, hora e fuso confirmados.
- [x] O formulário permite informar nome, e-mail e WhatsApp, conforme o cadastro anterior. Dados inválidos ou falhas de gravação permitem corrigir ou tentar novamente, sem confirmação indevida.
- [x] O Google Sheets identifica os inscritos desta aula separadamente. Um participante da edição anterior pode se cadastrar de novo e repetir o envio para a mesma edição não cria outra inscrição.
- [x] O fluxo encaminha para `/juan/obrigado` após o sucesso da inscrição. Essa página agradece e oferece um link direto para o grupo de WhatsApp.
- [x] As páginas e os registros do aulão anterior continuam disponíveis sem alteração de conteúdo.

## Verificação local

- [x] Verificar primeiro o contrato de cadastro, incluindo sucesso, repetição, entrada inválida e falha de integração. Distinguir testes simulados de gravações reais.
- [x] Revisar as duas páginas em celular e desktop, incluindo teclado, legibilidade, envio e destino do convite.
- [x] Registrar resultados de lint, typecheck, testes e build, com eventuais limitações. Na revisão de qualidade, conferir o isolamento das edições e o tratamento de dados pessoais.

## Referências e escolhas

O cartaz serviu como referência visual. O título e o enfoque corporativo seguem as últimas orientações do organizador. Corrigimos a grafia do sobrenome com base no [LinkedIn do convidado](https://www.linkedin.com/in/juanpabloboeira/), no [perfil docente da ESPM](https://www.espm.br/professores/juan-pablo-d-boeira/) e no [Innovation Center](https://www.innovationcenter.com.br/). A prévia aprovada utiliza a versão horizontal do retrato adaptada com ImageGen. O organizador confirmou o formato online, a publicação em https://neuralhub.ia.br/juan no repositório Mentoria-IA e o cadastro na planilha anterior em uma aba própria. A campanha assume gratuidade e distribuição do link via grupo, como na edição anterior.

O [post do Dr. Juan](https://lnkd.in/p/e35NZTZT) contextualiza a discussão sobre adoção de IA nas empresas. O exemplo de RH foi criado para a página. A seção sobre regulação distingue as sanções vigentes, conforme o [art. 52 da LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm#art52), da [proposta de classificação de risco e avaliação de impacto](https://www.camara.leg.br/proposicoesWeb/prop_mostrarintegra?codteor=2868197&filename=Tramitacao-PL+2338%2F2023#page=10) no [PL 2338/2023 em análise na Câmara](https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao=2487262). As orientações sobre incidentes seguem a [ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis). Em 14/12/2026, a ficha da Câmara indicava que a comissão especial aguardava o parecer do relator. O checklist de governança de cinco itens funciona no navegador. O convite de calendário tem o título completo e início às 22h UTC, sem estimar a duração do encontro.

## Evidências e ativação

- Em Node 24.22.3 e npm 11.19.1, o lint, o build, a checagem de tipos do navegador e do Node e os 418 testes passaram. Os 9 testes do cadastro exercitam a API e o código do Apps Script com dependências locais. Um teste confirma a separação das abas para um mesmo e-mail.
- A base e2c1d4b apresentava dois erros de tipos na plataforma. Para cumprir a verificação antes da publicação, as anotações passaram a aceitar o texto numérico usado no teste de duração e o retorno booleano do callback de cancelamento. A lógica da plataforma não mudou. O build avisou sobre um pacote acima de 500 kB em outra área do site.
- Em Playwright, 12 larguras entre 320 e 1920 px sem transbordamento horizontal. Testes em 390 e 1440 px incluíram foco por teclado, rejeição de telefone inválido, preservação dos dados em 503, passagem ao agradecimento com resposta simulada, checklist, link do calendário e FAQ. O convite do WhatsApp mostrou “Aulão da Mentoria Zero to Hero”. Não entramos no grupo.
- A versão offline sinaliza a simulação e fez zero solicitações HTTP ao passar pelo formulário no teste. É independente dos arquivos para publicação.
- O organizador autorizou uma prévia na Vercel em 14/12. A [prévia protegida](https://mentoria-2bqw1m8ln-andre-cardias-projects-ec75851b.vercel.app/) é uma cópia estática com formulário simulado. Os testes remotos em 390 e 1440 px verificaram as imagens, as fontes, o agradecimento, o convite do grupo, o calendário e a ausência de envio dos dados do formulário. O domínio neuralhub.ia.br continuou na mesma versão de produção.
- Versão 2 do Apps Script ativada em 14/12/2026 na implantação original da Neural Hub, sem trocar o endpoint nem os controles de acesso. Duas solicitações com o mesmo e-mail sintético na edição 2026-12-17 foram aceitas. Só a primeira gerou um identificador de inscrição. O teste local com a mesma pessoa em novembro e em dezembro confirmou a separação das abas.
- QA local aprovada. Na publicação, conferir `/juan`, `/juan/obrigado`, a inscrição no domínio público, a linha de teste na aba `Aula aberta 17-12-2026` e a preservação de `/aulao`. Retirar apenas o registro sintético ao concluir.

## Arquivos da entrega

- `docs/stories/2026-12-14-aula-aberta.md`
- `api/aulao-inscricao.js` e `api/__tests__/aulao-inscricao.test.js`
- `scripts/aulao/inscricoes.gs`
- `src/plataforma/lib/courses.js` e `src/plataforma/components/LessonQuiz.jsx` (somente anotações de tipos)
- `server/index.js`, `vite.config.js`, `vercel.json` e `eslint.config.js`
- `public/aula-aberta/index.html`, `obrigado.html`, `aula.css`, `inscricao.js`, `aula.ics`, `juan-boeira.webp` e `juan-boeira-menor.webp`

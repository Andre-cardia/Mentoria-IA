---
id: SPEC-formacoes
companions:
  - screens.md
  - brownfield.md
sources: []
---

> **Canonical contract.** This SPEC and the files in `companions:` are the complete, preservation-validated contract for what to build, test, and validate. Source documents listed in frontmatter are for traceability — consult them only if you need narrative rationale or prose color this contract intentionally omits.

# Épico 15 – Formações

## Why

Visão e oportunidade: a plataforma só oferece as aulas da mentoria, e `/formacoes` é um aviso "Em breve". A Neural Hub quer publicar cursos de formação completos e independentes, sob a marca Neural Hub Academy (Fundamentos da IA, NotebookLM, Lovable, Hermes…), cada um com módulos, aulas, simulados e certificado, para que o aluno estude uma ferramenta do começo ao fim. A gestão precisa montar esses cursos aos poucos, acrescentando módulos e aulas conforme o conteúdo é gravado, e acompanhar o progresso de cada turma.

## Capabilities

- **CAP-1**
  - **intent:** O aluno vê o catálogo de formações publicadas em uma grade de cards.
  - **success:** `/formacoes` lista só cursos publicados, cada card com capa, "Neural Hub Academy", título, nº de aulas e nº de módulos; clicar abre a página do curso; curso em rascunho não aparece.
- **CAP-2**
  - **intent:** O aluno vê a página do curso e retoma de onde parou.
  - **success:** A página mostra capa, "Neural Hub Academy", título, descrição, nº de módulos e aulas, selo "Certificado ao concluir" e o progresso em %; o botão diz "Começar curso" sem progresso e "Continuar curso" com progresso, e abre a primeira aula não concluída.
- **CAP-3**
  - **intent:** O aluno navega pelo conteúdo do curso organizado em módulos.
  - **success:** O conteúdo aparece em acordeão; cada módulo mostra número, título, nº de aulas e duração somada; aberto, lista as aulas com tipo, duração e estado concluída, e cada aula abre no player existente.
- **CAP-4**
  - **intent:** O aluno faz o simulado de fim de cada módulo.
  - **success:** O simulado aparece ao fim do módulo com o nº de perguntas e o botão "Fazer"; a nota vem do servidor, aprova com 7 (70%) ou mais, e o aluno tem duas tentativas.
- **CAP-5**
  - **intent:** O aluno faz o simulado do curso, com perguntas que misturam as aulas.
  - **success:** O botão "Simulado do Curso" sorteia 20 perguntas do curso (ou todas, se houver menos), corrige no servidor, aprova com 7 ou mais e dá duas tentativas, cada uma com novo sorteio.
- **CAP-6**
  - **intent:** O aluno que conclui o curso baixa o certificado.
  - **success:** Com todas as aulas assistidas e todas as atividades e simulados do curso feitos, a página do curso oferece um PDF com o nome do aluno, o curso e a data; antes disso, a opção não aparece.
- **CAP-7**
  - **intent:** A gestão cria e mantém cursos.
  - **success:** O admin cria, edita, ordena, publica, despublica e remove um curso com título, descrição e capa; o curso nasce em rascunho.
- **CAP-8**
  - **intent:** A gestão monta o conteúdo do curso aos poucos.
  - **success:** Dentro de um curso, o admin adiciona, edita, reordena e remove módulos e aulas a qualquer momento, inclusive com o curso publicado, e o aluno vê a mudança sem perder as aulas já concluídas.
- **CAP-9**
  - **intent:** A gestão monta as perguntas dos simulados.
  - **success:** O admin cadastra perguntas e opções do simulado de cada módulo; essas perguntas formam o banco do simulado do curso.
- **CAP-10**
  - **intent:** Formações e mentoria não se misturam no conteúdo.
  - **success:** Nenhum módulo de formação aparece em `/cursos`, no painel da mentoria, nas trilhas, nas galáxias da Corrida Estelar ou no cálculo de patentes.
- **CAP-11**
  - **intent:** A gestão acompanha o progresso dos alunos em cada curso.
  - **success:** Para cada curso, o admin vê os alunos com % de aulas concluídas, notas e tentativas dos simulados e quem já tem certificado.
- **CAP-12**
  - **intent:** Aulas e simulados das formações rendem pontos ao aluno.
  - **success:** Concluir uma aula de formação e ser aprovado num simulado somam pontos no ranking, com a mesma regra da mentoria, uma vez por item.

## Constraints

- Um só esquema de conteúdo: tabela nova `courses` e `modules.course_id` opcional; aulas, progresso, quiz e player são os atuais (detalhe em `brownfield.md`).
- Toda leitura da mentoria passa a excluir módulos com `course_id`; hoje há 14 consultas a `modules` no front sem esse filtro.
- Simulados são corrigidos e as tentativas contadas no servidor, no padrão de `submit_quiz_attempt`; `quiz_options.is_correct` nunca é legível por quem não é admin (retro do épico 14, item 7).
- O acesso às formações não pode depender de ser aluno da mentoria: o controle de acesso fica num ponto só, para que um futuro aluno "só Formações" veja as formações e nada da mentoria.
- Escrita de cursos, módulos, aulas e perguntas só para admin, lendo `app_metadata.role` (Story 14.2), nunca `user_metadata`.
- "Neural Hub Academy" é texto fixo da interface e do certificado, não um campo do curso.
- Visual com os tokens e componentes atuais, tema claro e escuro e layout responsivo; as imagens de referência definem o layout, não a paleta (ver `screens.md`).
- Aluno em `plataforma.html` (`/formacoes`, `/formacoes/:slug`); gestão em `gestao.html` (`/admin/formacoes`).
- Migrações idempotentes na sequência numerada; gates de lint, typecheck e testes; publicação só por merge no master.

## Non-goals

- Venda ou pagamento por curso.
- O perfil de aluno "só Formações" em si: só se prepara o ponto de controle de acesso.
- Página pública de verificação do certificado.
- Mudanças na área Cursos da mentoria além do filtro de isolamento.
- Fórum, comunidade ou materiais próprios por curso; tradução.

## Success signal

- O admin cria "Fundamentos da IA" com 3 módulos e 9 aulas e o publica; um aluno vê o card, assiste às aulas, faz os simulados de módulo e de curso, ganha pontos no ranking, chega a 100% e baixa o PDF com o próprio nome. No relatório, o admin vê esse aluno como concluído. Depois o admin acrescenta um 4º módulo: o aluno o vê, o progresso recalcula e nada aparece em `/cursos`.

## Assumptions

- O simulado do módulo é uma aula `lesson_type = 'quiz'` no fim do módulo, exibida como "Simulado do Módulo" e fora da contagem de aulas.
- O banco do simulado do curso é a soma das perguntas dos simulados de módulo do curso.
- Para o certificado, uma atividade ou simulado conta como feito quando o aluno envia a tentativa, aprovado ou não.
- Depois de duas tentativas sem aprovação o simulado fica bloqueado, e o admin pode liberar novas tentativas.
- Curso tem status rascunho/publicado.
- A capa vai para um bucket do Supabase Storage com leitura pública.
- A duração do módulo é a soma de `lessons.duration`.

- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Criar testes de banco (pgTAP ou script com JWT de aluno e admin) para as regras de leitura das Formações, o fechamento de is_correct, a checagem de certificação e o filtro de get_star_race.
  evidence: Todos os testes atuais simulam o cliente Supabase; as regras de segurança da 15-1 só são verificadas manualmente.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Definir o que acontece ao remover um curso com progresso de alunos (cascade apaga aulas, progresso e quizzes); tratar na story 15-2 com bloqueio, confirmação ou arquivamento.
  evidence: modules.course_id usa on delete cascade e lesson_progress/quiz_attempts cascateiam a partir de lessons, afetando pontos.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Avaliar o custo das regras de leitura com can_read_module por linha em consultas com embed (painel, ranking) e trocar por exists inline se pesar.
  evidence: modules e lessons passam a chamar uma função security definer por linha.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: LessonPage abre aula de formação publicada pela rota da mentoria (/cursos/:moduleId/aulas/:lessonId); alinhar ao criar a rota de aula das Formações na 15-3.
  evidence: LessonPage lê o módulo por id sem filtro de course_id; CursoPage já devolve não encontrado.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Trazer para o repositório as 5 migrações aplicadas em produção em 24/11 (20261124121406, 121856, 122000, 135552, 140049: pagamentos, leads/assessments e surveys do Nível IA).
  evidence: `supabase migration list --linked` mostra as 5 só no remoto; enquanto faltarem, `supabase db push` recusa e é preciso aplicar migrações novas com `db query -f` + `migration repair`.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-2-gestao-das-formacoes.md`
  summary: Na tela do aluno (15-3), esconder simulado de módulo sem perguntas e avaliar checagem de prontidão ao publicar curso (sem módulos, sem capa, simulado vazio).
  evidence: O botão "Simulado do módulo" cria a aula quiz antes de existir pergunta; publicar não valida conteúdo.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-2-gestao-das-formacoes.md`
  summary: Ordenação por arrastar (cursos, módulos, aulas) só funciona com mouse e grava em várias chamadas separadas; adicionar KeyboardSensor e um RPC de reordenação atômica, também em Cursos & Aulas da mentoria.
  evidence: Só PointerSensor configurado; persistOrder faz N updates paralelos sem transação (padrão herdado de AdminModulosPage).
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: Criar testes automatizados de banco para o limite NHF04 (módulo e curso), o sorteio do simulado do curso e o envio adulterado (pergunta fora do sorteio, chave malformada).
  evidence: Hoje só o ensaio manual em produção com rollback (/tmp/ensaio43/ensaio.sql) cobre essas regras; os testes do front simulam o RPC.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: Testar a tabela de rotas das Formações (/formacoes, /formacoes/:slug, /formacoes/:slug/aulas/:lessonId, /formacoes/:slug/simulado) em plataforma-main.jsx.
  evidence: Os testes montam cada página com rotas próprias; um erro de caminho no roteador real passaria.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: Dar ao admin um caminho para zerar ou conceder tentativas extras dos simulados de formação (story 15-6).
  evidence: Com duas tentativas usadas o aluno fica bloqueado (NHF04) e só um ajuste direto no banco libera.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: Mostrar estado de acesso negado ao aluno sem acesso às Formações, em vez de lista vazia ou "Formação não encontrada".
  evidence: O RLS esconde os cursos e a tela não distingue "sem acesso" de "não existe".
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: O catálogo busca todos os módulos e aulas de cada curso só para contar; trocar por contagem no servidor (view ou RPC) quando o catálogo crescer.
  evidence: FormacoesPage seleciona modules(id, order, lessons(id, lesson_type, order)) para cada curso publicado.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3-experiencia-do-aluno-nas-formacoes.md`
  summary: Em submit_quiz_attempt, pergunta sem opção correta ainda entra no total (nota máxima abaixo de 100%); a função da mentoria ficou idêntica à migração 35 de propósito.
  evidence: v_total conta todas as quiz_questions da aula, mas o join com a opção correta só acha as que têm is_correct.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3a-modulo-em-breve-e-aviso-do-curso.md`
  summary: Criar testes automatizados de banco (SQL/pgTAP) para o módulo "em breve": RLS de modules/lessons/quiz_questions/materials, submit_quiz_attempt (42501), start_course_quiz (sorteio e descarte) e submit_course_quiz (22023 com pergunta indisponível).
  evidence: Hoje só o ensaio manual em produção com rollback (/tmp/ensaio44/ensaio.sql) cobre essas regras; os testes do front simulam o banco.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3a-modulo-em-breve-e-aviso-do-curso.md`
  summary: lesson_progress ainda aceita marcar como concluída uma aula de módulo "em breve" (aba antiga aberta antes da marcação); avaliar exigir can_read_module na escrita.
  evidence: A policy de escrita de lesson_progress não consulta o módulo; só a leitura da aula é fechada pelo RLS.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-3a-modulo-em-breve-e-aviso-do-curso.md`
  summary: A regra de conclusão e do certificado (15-5) precisa decidir se módulos "em breve" contam: hoje o progresso da tela os ignora, então o aluno chega a 100% só com os módulos liberados.
  evidence: buildCourseOutline exclui módulos coming_soon de aulas, progresso e banco do simulado.

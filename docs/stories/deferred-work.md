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

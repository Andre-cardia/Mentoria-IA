# Formações — telas

Layout tirado das imagens de referência enviadas por Andre. Cores, fontes e raios vêm dos tokens atuais (`--panel`, `--line-strong`, `--accent-text`, `--accent-soft`, `--muted`, Space Mono nos rótulos), nos temas claro e escuro.

## Aluno — `/formacoes` (CAP-1)

- Cabeçalho da página no padrão das demais (rótulo em Space Mono + título).
- Grade de cards, 4 por linha no desktop, 1 no mobile.
- Card: capa no topo (imagem do curso, com o selo da marca no canto); abaixo, "NEURAL HUB ACADEMY" em caixa alta, título, divisor e a linha "▷ N aulas · ≋ N módulos".
- Card inteiro é clicável.
- Sem cursos publicados: estado vazio no estilo do placeholder atual.

## Aluno — `/formacoes/:slug` (CAP-2, CAP-5, CAP-6)

- Bloco de destaque: capa à esquerda; à direita, etiqueta "Neural Hub Academy", título, descrição, linha "N módulos · N aulas · Certificado ao concluir".
- Botão principal "Começar curso" / "Continuar curso" com barra de progresso e %.
- Botão secundário "Simulado do Curso" com legenda "20 perguntas misturando as aulas".
- Certificado disponível: botão "Baixar certificado" (PDF com nome do aluno, curso, data e "Neural Hub Academy") no mesmo bloco.
- Simulados mostram tentativas restantes (de 2) e a melhor nota; bloqueado após duas reprovações.

## Aluno — Conteúdo do curso (CAP-3, CAP-4)

- Título "Conteúdo do curso" e, à direita, "N módulos · N aulas".
- Um painel por módulo: "MÓDULO N", título, chips "▷ N aulas" e "◷ duração", seta de abrir/fechar.
- Aberto: lista de aulas com ícone de estado (concluída = check; pendente = play), título, "Tipo · duração" e seta para a aula.
- Última linha do módulo: "Simulado do Módulo · N perguntas" com botão "Fazer".

## Gestão — `/admin/formacoes` (CAP-7, CAP-8, CAP-9)

- Lista de cursos com status (rascunho/publicado), ordenação e ações editar, publicar/despublicar, remover.
- Editor do curso: dados (título, descrição, capa) e, abaixo, a árvore módulos → aulas com "+ Módulo" e "+ Aula" sempre visíveis, reordenação e edição em linha, no padrão de `AdminModulosPage`.
- Aula reaproveita o formulário atual de tipos (vídeo, texto, atividade, quiz) e o `QuizBuilder` para o simulado do módulo.
- Remover exige confirmação (`ConfirmModal`).

## Gestão — progresso por curso (CAP-11)

- Por curso: tabela de alunos com % de aulas, nota e tentativas de cada simulado e marca de certificado obtido.
- Ação de liberar novas tentativas de um simulado bloqueado.
- Mesmo padrão de tabela de `AdminProgressoPage`.

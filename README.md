# Dashboard Operacional

Sistema estatico para operar leads, servicos, orcamentos e financeiro em uma base unica.

## Arquivos principais

- `index.html`: visao geral
- `leads.html`: CRM e planejamento com IA
- `produtos.html`: catalogo de servicos
- `orcamentos.html`: propostas e PDF
- `financeiro.html`: lancamentos e fluxo de caixa
- `app.js`: regras, persistencia e interacoes
- `styles.css`: visual compartilhado
- `supabase-config.js`: configuracao opcional do Supabase
- `ai-config.js`: configuracao do Ollama local
- `docs/supabase-schema.sql`: schema opcional da sincronizacao remota

## Como usar

1. Abra qualquer pagina HTML no navegador.
2. Cadastre seus primeiros leads, servicos, orcamentos e lancamentos.
3. O dashboard passa a refletir seus dados reais automaticamente.

Sem Supabase, o sistema funciona com `localStorage`.

## IA local

Para usar os recursos com Ollama:

```bash
ollama pull llama3.2
```

Se o navegador bloquear a conexao local, abra o projeto por `http://127.0.0.1` em vez de `file://`.

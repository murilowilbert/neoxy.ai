---
name: prospeccao-clientes-regional
description: Encontra, pesquisa e qualifica os melhores candidatos a se tornarem clientes da Neoxy.ai em uma região/cidade e nicho específicos, gerando ranking com pontuação ICP e mensagem humanizada de abordagem.
category: propria
source: Neoxy.ai Growth Ops
version: 1.0.0
---

# 🎯 Prospecção Regional de Clientes — Neoxy.ai

Skill operacional para descobrir empresas locais com alto potencial de contratar a **NEO (Neoxy.ai)** em qualquer cidade/região e segmento.

---

## 1. Entradas Necessárias
Solicite ou identifique no pedido do usuário:
- **Região / Cidade / Bairro:** ex: *"Caxias do Sul - RS"*, *"Vale do Sinos"*, *"Florianópolis - SC"*
- **Nicho(s) alvo:** ex: *Ferragens / Materiais de Construção, Pet Shops / Clínicas Vet, Autopeças, Clínicas Estéticas, Escritórios de Contabilidade*
- **Quantidade de leads desejada:** padrão `15` empresas ranqueadas

## 2. Leitura Seletiva no Vault
- Ler apenas `obsidian/01-Project/Vision.md` e `obsidian/conteudo/brandings/neoxy-ai/briefing/briefing.md`.

## 3. Critérios de Pontuação ICP (0 a 100 pontos)
Avalie cada empresa encontrada (Google Maps, Instagram, Site, WhatsApp Business):
- **Volume de demanda / movimentação (+25 pts):** Muitas avaliações no Google (50+), postagens ativas, múltiplos serviços ou grande catálogo.
- **Uso ativo de WhatsApp como canal de venda (+25 pts):** Link de WhatsApp na bio do Instagram ou ficha do Google.
- **Sinal claro de dor no atendimento (+25 pts):** Avaliações citando demora no WhatsApp, ausência de resposta fora do horário, ou bot travado de "Digite 1".
- **Fit com módulos NEO (+15 pts):** Estoque com muitos SKUs (ferragens/autopeças), agenda recorrente (pet/clínica) ou recebimento de documentos/boletos (escritório).
- **Maturidade digital mínima (+10 pts):** Possui Instagram/site minimamente cuidado e decisor identificável.

## 4. Fluxo de Execução
1. Pesquisar empresas reais na região e nicho solicitados (Google / Google Maps / Instagram).
2. Coletar: Nome, Nicho, Cidade/Bairro, Nota e nº de avaliações no Google, Instagram, WhatsApp/Telefone público, Site, e "Sinal de Dor Observado".
3. Calcular o **Score ICP (0–100)** e ordenar do melhor candidato ao menor.
4. Para os **Top 5**, redigir uma mensagem curta de primeiro contato para WhatsApp/Direct — **passando obrigatoriamente pela skill `skills/externas/humanizer/SKILL.md`** (sem spam, sem cara de texto pronto, citando um detalhe real da loja!).
5. Salvar o relatório opcionalmente em `obsidian/conteudo/prospeccao/<cidade-nicho-YYYY-MM>.md`.

## 5. Formato de Saída
Entregar tabela ranqueada + Top 5 com dor específica + script humanizado pronto para envio.

---
name: humanizer
description: Remove padrões artificiais de escrita de IA em conversas de WhatsApp, legendas, carrosséis e textos comerciais, deixando a comunicação natural, brasileira e humana.
category: externa
source: https://github.com/blader/humanizer (baseado em Wikipedia WikiProject AI Cleanup, adaptado para PT-BR e WhatsApp da Neoxy.ai)
version: 1.1.0
---

# Humanizer — Comunicação Natural Anti-Robô (PT-BR / Neoxy.ai)

Baseada no repositório open-source **`blader/humanizer`** (que cataloga os sinais clássicos de escrita de IA documentados no *WikiProject AI Cleanup* da Wikipédia) e adaptada para o português falado no Brasil, tanto no **bot de WhatsApp** quanto em **copy, briefings e carrosséis**.

---

## 1. Sinais de Escrita Artificial a Eliminar (Checklist)

### A. Aberturas Artificiais e Bajuladoras (Sycophancy)
- **Evitar:** *"Com certeza!"*, *"Excelente pergunta!"*, *"Fico muito feliz em ajudar!"*, *"É um prazer atendê-lo!"*, *"Certamente!"*, *"Sem dúvida alguma!"*, *"Ótima escolha!"*.
- **Substituir por:** Ir direto ao assunto com cordialidade real: *"Tenho sim!"*, *"Temos essa aqui na loja"*, *"Consigo ver pra você agora"*, *"Opa, tudo certo?"*.

### B. Fechamentos Genéricos de Robô / Call Center
- **Evitar:** *"Qualquer dúvida estou à disposição!"*, *"Espero ter ajudado!"*, *"Conte sempre conosco!"*, *"Fico no aguardo do seu retorno para prosseguirmos!"*.
- **Substituir por:** Próximo passo concreto ou nada: *"Quer que eu já separe?"*, *"Qual medida você precisa?"*, *"Prefere retirar no balcão ou tele-entrega?"*.

### C. Travessões Longos (`—`) e Listas Rígidas
- **Evitar:** Usar `—` no meio de toda frase ou despejar listas `- **Item:** descrição longa` no WhatsApp.
- **Substituir por:** Frases curtas separadas por ponto ou vírgula natural, organizadas em 1 a 2 bolhas curtas.

### D. Tríades Forçadas e Contrastes Dramáticos ("Não é apenas X, é Y")
- **Evitar:** *"rápido, prático e eficiente"*, *"robusto, completo e inovador"*, *"Não é apenas um produto, é uma experiência transformadora"*.
- **Substituir por:** Fatos concretos (preço, medida, disponibilidade, prazo real).

### E. Vocabulário Inflado de IA ("Puffery")
- **Evitar:** *alavancar, ecossistema, robusto, excepcional, inovador, revolucionário, jornada, otimizar sua experiência, solução definitiva, de ponta, indispensável, neste contexto, vale ressaltar, ademais, portanto*.
- **Substituir por:** Linguagem cotidiana de conversa entre duas pessoas reais.

---

## 2. Processo em 2 Passagens (Método `blader/humanizer`)

Sempre aplique duas passagens ao revisar um prompt, resposta ou legenda:

1. **Passagem 1 — Reescrita Natural:**
   - Remova aberturas bajuladoras, clichês, travessões excessivos e adjetivos vazios.
   - Varie o tamanho das frases (misture frases curtas com médias).
   - Espelhe o nível de formalidade do cliente (nem gíria forçada, nem burocracia engessada).
2. **Passagem 2 — Verificação de Fatos & Restrições:**
   - Confirme que **nenhum preço, código, horário, endereço, link ou regra comercial** foi alterado.
   - No bot WhatsApp, confirme que tags ocultas (`[HANDOFF]`, `[MISSED_DEMAND:...]`, `{{COD:...}}`, `[SENTIMENT:...]`) permaneceram intactas e que nenhuma palavra proibida (`sistema`, `robô`, `planilha`, `inteligência artificial`) vazou.

---

## 3. Integração no Código da Neoxy.ai
- Regras no System Prompt: `src/modules/ai/promptFactory.js`
- Filtro pós-geração determinístico: `src/modules/ai/humanizerFilter.js`
- Teste automatizado: `npm run test:humanizer`

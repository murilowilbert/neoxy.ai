const assert = require('assert');
const { humanizeWhatsAppReply } = require('../src/modules/ai/humanizerFilter');

const cases = [
  {
    name: 'Remove abertura bajuladora e fechamento de call center',
    input:
      'Com certeza! Temos a **Ducha Lorenzetti 220V** por **R$ 129,90** disponível para retirada hoje.\n\nQualquer dúvida estou à disposição!',
    check(out) {
      assert(!out.toLowerCase().startsWith('com certeza'), `Não removeu abertura: ${out}`);
      assert(!out.includes('**'), `Não converteu bold markdown: ${out}`);
      assert(out.includes('*Ducha Lorenzetti 220V*'), `Perdeu produto: ${out}`);
      assert(out.includes('*R$ 129,90*'), `Perdeu preço: ${out}`);
      assert(!out.toLowerCase().includes('disposição'), `Não removeu fechamento robótico: ${out}`);
    }
  },
  {
    name: 'Remove travessões excessivos e bullet lists rígidas',
    input:
      'Excelente pergunta! Temos duas opções — todas a pronta entrega:\n- *Torneira Gourmet* por *R$ 189,00*\n• *Torneira Simples* por *R$ 49,90*',
    check(out) {
      assert(!out.toLowerCase().includes('excelente pergunta'), `Não removeu abertura: ${out}`);
      assert(!out.includes('—'), `Não removeu travessão: ${out}`);
      assert(!/^[ \t]*[-•]/m.test(out), `Não removeu bullets: ${out}`);
      assert(out.includes('*R$ 189,00*') && out.includes('*R$ 49,90*'), `Perdeu preços: ${out}`);
    }
  },
  {
    name: 'Neutraliza vazamento de vocabulário interno',
    input: 'Verifiquei no nosso banco de dados e na nossa planilha que temos 12 unidades.',
    check(out) {
      assert(!/banco de dados|planilha/i.test(out), `Vazou termo proibido: ${out}`);
      assert(out.includes('12 unidades'), `Perdeu quantidade: ${out}`);
    }
  },
  {
    name: 'Preserva resposta curta já humana sem destruir significado',
    input: 'Opa! Temos sim, sai por *R$ 35,00*. Quer que eu deixe separado?',
    check(out) {
      assert.strictEqual(out, 'Opa! Temos sim, sai por *R$ 35,00*. Quer que eu deixe separado?');
    }
  }
];

let passed = 0;
for (const tc of cases) {
  const output = humanizeWhatsAppReply(tc.input);
  tc.check(output);
  passed += 1;
  console.log(`✅ [PASS] ${tc.name}`);
  console.log(`   -> ${output.replace(/\n/g, ' \\n ')}`);
}

console.log(`\n🎉 Humanizer tests passed: ${passed}/${cases.length}`);

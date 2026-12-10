import React from 'react';
import { PenOff, ShieldCheck, Cloud } from 'lucide-react';

const benefits = [
  {
    icon: <PenOff className="w-6 h-6 text-primary" />,
    title: "Adeus aos garranchos",
    description: "Fim das dúvidas na hora de comprar o remédio. Emissão digital 100% legível para tutores e farmacêuticos."
  },
  {
    icon: <ShieldCheck className="w-6 h-6 text-secondary" />,
    title: "QR Code Único",
    description: "Segurança total contra fraudes e controle de dispensação. A farmácia valida a receita instantaneamente."
  },
  {
    icon: <Cloud className="w-6 h-6 text-primary" />,
    title: "Histórico na nuvem",
    description: "Todas as receitas salvas e organizadas em um só lugar. Acesse de qualquer dispositivo a qualquer momento."
  }
];

const Benefits = () => {
  return (
    <section id="beneficios" className="py-24 bg-muted/50">
      <div className="container mx-auto px-4">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl md:text-4xl font-serif font-bold text-foreground mb-4">
            Benefícios Exclusivos
          </h2>
          <p className="text-lg text-muted-foreground">
            Descubra por que o MedPet é a melhor escolha para modernizar sua clínica e oferecer um atendimento de excelência.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {benefits.map((benefit, index) => (
            <div 
              key={index} 
              className="bg-card p-8 rounded-2xl shadow-sm border border-border hover:border-[var(--mp-sage)] hover:shadow-[0_0_0_3px_rgba(74,124,89,0.12)] transition-all duration-200 group"
            >
              <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-6 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                {React.cloneElement(benefit.icon, { 
                  className: "w-6 h-6 transition-colors group-hover:text-primary-foreground" 
                })}
              </div>
              <h3 className="text-xl font-bold text-foreground mb-3">{benefit.title}</h3>
              <p className="text-muted-foreground leading-relaxed">{benefit.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Benefits;

import React from 'react';
import { FileText, Send, QrCode } from 'lucide-react';

const steps = [
  {
    icon: <FileText className="w-8 h-8 text-primary" />,
    title: "O Veterinário Prescreve",
    description: "Emissão ágil com textos padrão e cálculo fácil. Tudo na palma da sua mão."
  },
  {
    icon: <Send className="w-8 h-8 text-secondary" />,
    title: "O Tutor Recebe",
    description: "Receita enviada automaticamente por e-mail, WhatsApp ou em PDF, impossível de perder."
  },
  {
    icon: <QrCode className="w-8 h-8 text-primary" />,
    title: "A Farmácia Valida",
    description: "Leitura do QR Code único para garantir a autenticidade e evitar reutilizações."
  }
];

const HowItWorks = () => {
  return (
    <section id="como-funciona" className="py-24 bg-card">
      <div className="container mx-auto px-4">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl md:text-4xl font-serif font-bold text-foreground mb-4">
            Como Funciona
          </h2>
          <p className="text-lg text-muted-foreground">
            Três passos simples para digitalizar o processo de emissão de receitas na sua clínica veterinária.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8 relative">
          {/* Connecting line for desktop */}
          <div className="hidden md:block absolute top-12 left-[15%] right-[15%] h-[2px] bg-gradient-to-r from-primary/10 via-secondary/20 to-primary/10 -z-10"></div>

          {steps.map((step, index) => (
            <div key={index} className="relative flex flex-col items-center text-center group">
              <div className="w-24 h-24 rounded-full bg-background border-4 border-card shadow-xl flex items-center justify-center mb-6 group-hover:-translate-y-2 transition-transform duration-300">
                <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center">
                  {step.icon}
                </div>
              </div>
              <h3 className="text-xl font-bold text-foreground mb-3">{step.title}</h3>
              <p className="text-muted-foreground leading-relaxed">{step.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;

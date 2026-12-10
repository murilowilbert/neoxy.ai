import React from 'react';
import { Link } from 'react-router-dom';

const Footer = () => {
  return (
    <footer className="bg-foreground text-background">
      {/* Final CTA Section */}
      <div className="container mx-auto px-4 py-20 border-b border-white/10">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-8">
            Pronto para modernizar sua clínica?
          </h2>
          <p className="text-lg text-muted-foreground mb-10 max-w-2xl mx-auto">
            Junte-se a milhares de veterinários que já abandonaram o papel e oferecem uma experiência digital, segura e rápida.
          </p>
          <Link to="/signup" className="inline-flex items-center justify-center px-8 py-4 text-lg font-semibold text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-all shadow-lg hover:shadow-primary/25 hover:-translate-y-0.5">
            Criar minha conta gratuita
          </Link>
        </div>
      </div>

      {/* Footer Bottom */}
      <div className="container mx-auto px-4 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xl font-bold">MedPet</span>
        </div>
        <p className="text-sm text-muted-foreground">
          © 2026 MedPet. Todos os direitos reservados.
        </p>
        <div className="flex gap-4 text-sm text-muted-foreground">
          <a href="#" className="hover:text-white transition-colors">Termos de Uso</a>
          <a href="#" className="hover:text-white transition-colors">Privacidade</a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

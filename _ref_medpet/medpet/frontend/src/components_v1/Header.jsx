import React from 'react';
import { Link } from 'react-router-dom';
import { Stethoscope } from 'lucide-react';

const Header = () => {
  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur-md">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <div className="bg-primary/10 p-2 rounded-lg text-primary">
            <Stethoscope className="w-6 h-6" />
          </div>
          <span className="text-xl font-bold text-foreground">MedPet</span>
        </div>

        {/* Navigation */}
        <nav className="hidden md:flex items-center gap-8">
          <a href="#como-funciona" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
            Como Funciona
          </a>
          <a href="#beneficios" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
            Benefícios
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-4">
          <Link to="/login" className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-primary bg-transparent border border-primary rounded-md hover:bg-primary/5 transition-colors">
            Acessar Sistema
          </Link>
          <Link to="/signup" className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-md hover:bg-primary/90 transition-colors shadow-sm">
            Criar Conta
          </Link>
        </div>
      </div>
    </header>
  );
};

export default Header;

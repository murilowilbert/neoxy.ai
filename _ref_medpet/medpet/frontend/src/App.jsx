import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Header from './components/Header';
import Hero from './components/Hero';
import HowItWorks from './components/HowItWorks';
import Benefits from './components/Benefits';
import Footer from './components/Footer';
import Login from './Login';
import Signup from './Signup';
import Instructions from './Instructions';
import Prescriptions from './Prescription';
import Validator from './Validator';
import PharmacyHome from './PharmacyHome';

function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col font-sans">
      <Header />
      <main className="flex-1">
        <Hero />
        <HowItWorks />
        <Benefits />
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/instructions" element={<Instructions />} />
      <Route path="/prescriptions" element={<Prescriptions />} />
      <Route path="/validator/:id" element={<Validator />} />
      <Route path="/pharmacy" element={<PharmacyHome />} />
    </Routes>
  );
}

export default App;

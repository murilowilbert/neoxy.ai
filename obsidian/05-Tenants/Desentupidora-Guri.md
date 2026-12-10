---
title: Tenant Piloto — Desentupidora Guri
tags: [tenant, services, piloto, desentupidora, agenda, links]
updated: 2026-12-10
---

# 🚛 Tenant Piloto — Desentupidora Guri (`desentupidora-guri`)

Voltar ao índice: [[_START_HERE]] · Arquitetura do Módulo: [[Modulo-Agenda-Clientes]] · Agregador: [[Modulo-Web-Links]]

---

## 1. Perfil Operacional & Identidade Oficial (`@desentupidora.guri`)
- **Slug:** `desentupidora-guri` · **Instagram:** `@desentupidora.guri` · **Site:** `desentupidoraguri.com.br` · **WhatsApp:** `(51) 99132-5265`
- **Tipo de Negócio (`businessType`):** `SERVICES`
- **Segmento:** Desentupimento residencial/comercial, hidrojateamento de alta pressão, limpeza de fossa e caixa de gordura (*Soluções Ambientais*).
- **Região de Atuação:** Vale do Sinos • Paranhana • Serra (RS).
- **Paleta de Marca Extraída do Instagram (aplicada no Link Hub `/desentupidora-guri/links`):**
  - **Modo:** Light corporativo limpo (`#F2F6FA` canvas · `#FFFFFF` cards · `#E7F0F8` superfícies secundárias)
  - **Azul Marinho Corporativo (Destaques / Tipografia):** `#0F2447` / `#132F5E`
  - **Azul Água (Gota do Logo / CTA Principal):** `#0B7AC8`
  - **Verde Ambiental (Onda do Logo / CTA Navbar & Degradê do Cupom):** `#259A5A`
- **Operação de Agenda:** A equipe interna registra ordens de serviço/visitas no painel (ou via comando `!agenda` no WhatsApp), e o bot atua de forma **proativa** enviando confirmações no WhatsApp para o cliente antes do atendimento e atualizando o status na agenda em tempo real.

---

## 2. Configuração Modular Ativa
- **Módulos habilitados:** `services`, `appointments`, `professionals`, `clients`, `promotions`, `whatsapp`, `ai_settings`.
- **Flags da Agenda (`agendaFeatures`):**
  - `autoConfirmation: true` (confirmação automática via WhatsApp antes da visita)
  - `whatsappCommand: true` (comando `!agenda` liberado para operadores com `Função = Ativado`)
  - `clientSelfBooking: false` *(opcionalmente testável via Super Admin; operação real guiada pela equipe)*

---

## 3. Recursos & Serviços Piloto
- **Equipes / Recursos (`professionals`):**
  - `Equipe Móvel 01 (Carlos Guri)`
  - `Caminhão Hidrojato 02 (Unidade Pesada)`
- **Serviços com Variações de Complexidade (`services`):**
  - **Desentupimento de Pia, Ralo ou Vaso Sanitário** (`GURI-DES-01`, Máquina K-500 / Roto-Rooter) — variações: *Residencial Simples (até 5m)*, *Tubulação Longa (5 a 15m)*, *Comercial / Condomínio*.
  - **Hidrojateamento de Alta Pressão & Caixa de Gordura** (`GURI-HID-02`) — variações por porte de caixa/tubulação.
- **Clientes Piloto (`clients`):**
  - `Restaurante Sabor do Sul`
  - `Condomínio Residencial Bela Vista`

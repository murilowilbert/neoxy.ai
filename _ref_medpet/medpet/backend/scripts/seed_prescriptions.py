"""
Script para popular o banco de dados com prescrições de exemplo.
Cria um veterinário de teste (se necessário) e insere prescrições variadas.
"""
import sys
import os

# Ensure parent directory is on the path so app modules resolve
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from sqlmodel import Session, select
from app.core.db import engine, init_db
from app.models.user import User, Veterinarian, UserRole
from app.models.prescription import Prescription
from app.core.security import get_password_hash

# ---------------------------------------------------------------------------
# 1. Garantir que as tabelas existam
# ---------------------------------------------------------------------------
with Session(engine) as session:
    init_db(session)

# ---------------------------------------------------------------------------
# 2. Buscar ou criar um veterinário de teste
# ---------------------------------------------------------------------------
VET_EMAIL = "vet@example.com"
VET_PASSWORD = "password123"
VET_NAME = "Dr. Carlos Silva"
VET_CRMV = "CRMV-SC-12345"

with Session(engine) as session:
    user = session.exec(select(User).where(User.email == VET_EMAIL)).first()
    if not user:
        user = User(
            email=VET_EMAIL,
            full_name=VET_NAME,
            role=UserRole.VETERINARIAN,
            hashed_password=get_password_hash(VET_PASSWORD),
            is_active=True,
        )
        session.add(user)
        session.flush()

        vet = Veterinarian(user_id=user.id, crmv=VET_CRMV)
        session.add(vet)
        session.commit()
        session.refresh(user)
        print(f"[+] Veterinário criado: {VET_EMAIL} / {VET_PASSWORD}")
    else:
        print(f"[=] Veterinário já existe: {VET_EMAIL}")

    # Buscar o veterinarian entry para pegar o user_id correto
    vet = session.exec(
        select(Veterinarian).where(Veterinarian.user_id == user.id)
    ).first()

    if not vet:
        print("[!] Erro: Veterinarian entry não encontrado.")
        sys.exit(1)

    vet_user_id = vet.user_id
    print(f"    user_id do veterinário: {vet_user_id}")

# ---------------------------------------------------------------------------
# 3. Inserir prescrições de exemplo
# ---------------------------------------------------------------------------
sample_prescriptions = [
    {
        "tutor_name": "Maria Oliveira",
        "pet_name": "Rex",
        "species": "Canino",
        "breed": "Pastor Alemão",
        "age": 5,
        "pet_weight": 32.0,
        "instruction": "Amoxicilina 500mg - 1 comprimido a cada 12 horas por 7 dias. Administrar junto com a alimentação. Manter hidratação adequada.",
        "is_active": True,
    },
    {
        "tutor_name": "João Santos",
        "pet_name": "Mimi",
        "species": "Felino",
        "breed": "Siamês",
        "age": 3,
        "pet_weight": 4.2,
        "instruction": "Prednisolona 5mg - 1/2 comprimido a cada 24 horas por 5 dias. Reduzir gradualmente conforme melhora clínica. Retorno em 10 dias.",
        "is_active": True,
    },
    {
        "tutor_name": "Ana Paula Costa",
        "pet_name": "Thor",
        "species": "Canino",
        "breed": "Labrador Retriever",
        "age": 7,
        "pet_weight": 35.5,
        "instruction": "Carprofeno 75mg - 1 comprimido a cada 12 horas por 10 dias. Uso para dor articular. Não administrar em jejum. Monitorar função renal.",
        "is_active": True,
    },
    {
        "tutor_name": "Pedro Almeida",
        "pet_name": "Luna",
        "species": "Felino",
        "breed": "Persa",
        "age": 2,
        "pet_weight": 3.8,
        "instruction": "Metronidazol suspensão 40mg/mL - 0.5mL a cada 12 horas por 7 dias. Agitar bem antes de usar. Armazenar em geladeira após aberto.",
        "is_active": True,
    },
    {
        "tutor_name": "Fernanda Lima",
        "pet_name": "Bob",
        "species": "Canino",
        "breed": "Bulldog Francês",
        "age": 4,
        "pet_weight": 12.0,
        "instruction": "Cefalexina 250mg - 1 comprimido a cada 8 horas por 10 dias. Tratamento de piodermite. Banho com shampoo de clorexidina 2x/semana.",
        "is_active": False,
    },
    {
        "tutor_name": "Roberto Mendes",
        "pet_name": "Mel",
        "species": "Canino",
        "breed": "Golden Retriever",
        "age": 8,
        "pet_weight": 30.0,
        "instruction": "Omeprazol 20mg - 1 cápsula em jejum, 30 min antes da alimentação, por 14 dias. Dieta branda (ração hipoalergênica). Evitar petiscos.",
        "is_active": True,
    },
    {
        "tutor_name": "Camila Rodrigues",
        "pet_name": "Simba",
        "species": "Felino",
        "breed": "Maine Coon",
        "age": 6,
        "pet_weight": 7.5,
        "instruction": "Doxiciclina 50mg - 1 comprimido a cada 24 horas por 21 dias. Administrar com alimento para evitar irritação esofágica. Não partir o comprimido.",
        "is_active": True,
    },
    {
        "tutor_name": "Lucas Ferreira",
        "pet_name": "Pipoca",
        "species": "Canino",
        "breed": "Poodle",
        "age": 10,
        "pet_weight": 5.5,
        "instruction": "Enalapril 5mg - 1/2 comprimido a cada 12 horas, uso contínuo. Monitorar pressão arterial e função renal a cada 3 meses. Dieta hipossódica.",
        "is_active": True,
    },
    {
        "tutor_name": "Juliana Souza",
        "pet_name": "Bela",
        "species": "Canino",
        "breed": "Shih Tzu",
        "age": 3,
        "pet_weight": 6.0,
        "instruction": "Tobramicina colírio 0.3% - 1 gota em cada olho a cada 6 horas por 7 dias. Limpar secreção antes da aplicação com soro fisiológico.",
        "is_active": False,
    },
    {
        "tutor_name": "Marcos Pereira",
        "pet_name": "Pandora",
        "species": "Felino",
        "breed": "Ragdoll",
        "age": 4,
        "pet_weight": 5.0,
        "instruction": "Fluoxetina 10mg - 1/4 comprimido a cada 24 horas por 30 dias. Tratamento de ansiedade. Associar enriquecimento ambiental. Retorno em 30 dias.",
        "is_active": True,
    },
    {
        "tutor_name": "Patrícia Nunes",
        "pet_name": "Zeus",
        "species": "Canino",
        "breed": "Rottweiler",
        "age": 6,
        "pet_weight": 45.0,
        "instruction": "Condroitina + Glucosamina 500mg - 2 comprimidos a cada 24 horas por 60 dias. Suporte articular. Manter peso ideal. Exercícios de baixo impacto.",
        "is_active": True,
    },
    {
        "tutor_name": "Rafaela Dias",
        "pet_name": "Nina",
        "species": "Canino",
        "breed": "Dachshund",
        "age": 9,
        "pet_weight": 8.0,
        "instruction": "Gabapentina 100mg - 1 cápsula a cada 8 horas por 14 dias. Dor neuropática (hérnia discal). Repouso absoluto. Evitar escadas e saltos.",
        "is_active": True,
    },
]

with Session(engine) as session:
    # Verificar se já existem prescrições para este vet
    existing = session.exec(
        select(Prescription).where(Prescription.user_id == vet_user_id)
    ).all()

    if len(existing) >= 10:
        print(f"[=] Já existem {len(existing)} prescrições. Pulando seed.")
    else:
        for data in sample_prescriptions:
            prescription = Prescription(
                user_id=vet_user_id,
                **data,
            )
            session.add(prescription)

        session.commit()
        print(f"[+] {len(sample_prescriptions)} prescrições de exemplo inseridas com sucesso!")

print()
print("=" * 50)
print("Credenciais do veterinário de teste:")
print(f"  Email: {VET_EMAIL}")
print(f"  Senha: {VET_PASSWORD}")
print("=" * 50)

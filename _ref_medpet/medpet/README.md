# Backend

> ⚠️ Observação: o fluxo para Linux/Mac não foi completamente testado. Se houver algum problema, será necessário pesquisar a solução conforme o erro encontrado.

Este projeto possui o backend na pasta `backend`.

## 1) Entrar no diretório do backend

```bat
cd backend
```

## 2) Preparar ambiente virtual

### Windows

```bat
python -m venv .venv
.venv\scripts\activate
python -m pip install --upgrade pip
echo * > .venv\.gitignore
pip install -r requirements.txt
```

### Linux/Mac

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
echo '*' > .venv/.gitignore
pip install -r requirements.txt
```

> Nas próximas execuções só é necessário ativar a venv:
>
> - Windows: `.venv\scripts\activate`
> - Linux/Mac: `source .venv/bin/activate`

## 3) Configurar variáveis de ambiente

Crie um arquivo `.env` na raiz do projeto (mesmo nível de `backend`).

Campos obrigatórios:

- `SECRET_KEY`
- `FIRST_SUPERUSER_FULL_NAME`
- `FIRST_SUPERUSER_EMAIL`
- `FIRST_SUPERUSER_PASSWORD`

Exemplo:

```env
SECRET_KEY=6270f06dc14778b20406df447035954400013a80ab1a793d45079026edf39115
FIRST_SUPERUSER_FULL_NAME=admin
FIRST_SUPERUSER_EMAIL=admin@example.com
FIRST_SUPERUSER_PASSWORD=password
```

## 4) Rodar script de configuração do banco

Ainda dentro de `backend`:

### Windows

```bat
scripts\prestart.bat
```

### Linux/Mac

```bash
bash scripts/prestart.sh
```

## 5) Subir o backend com FastAPI

Ainda dentro de `backend` e com a venv ativa:

```bash
fastapi dev
```

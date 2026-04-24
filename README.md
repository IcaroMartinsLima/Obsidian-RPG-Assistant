# Obsidian Assistant

Assistente de notas com IA para o Obsidian, rodando 100% local.

## Requisitos

- Node.js 18+
- Obsidian com o plugin **Local REST API** instalado e ativo
- Chave de API da Anthropic

## Instalação

```bash
# 1. Entre na pasta
cd obsidian-assistant

# 2. Instale as dependências
npm install

# 3. Copie e configure o .env
cp .env.example .env
# Edite o arquivo .env com suas chaves

# 4. Inicie o servidor
npm start
```

## Configuração (.env)

```
GROQ_API_KEY=sua-chave-anthropic
OBSIDIAN_API_KEY=sua-chave-obsidian  # opcional, pode configurar pela UI
OBSIDIAN_PORT=27124
PORT=3131
```

## Uso

Após iniciar, abra o navegador em:
```
http://localhost:3131
```

1. Clique no status no topo para abrir o painel lateral
2. Cole a API Key do plugin Local REST API do Obsidian
3. Clique em "Testar conexão"
4. Comece a conversar em linguagem natural!

## Como pegar a API Key do Obsidian

1. Abra o Obsidian
2. Vá em Configurações > Community Plugins > Local REST API
3. Copie a API Key gerada


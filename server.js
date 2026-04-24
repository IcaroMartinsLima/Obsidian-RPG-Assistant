require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const https = require('https');
const http = require('http');

const app = express();
const PORT = process.env.PORT || 3131;

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.raw({ type: '*/*' }));
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ──────────────────────────────────────────────────────
const ts  = () => new Date().toLocaleTimeString('pt-BR');
const log = (icon, msg) => console.log(`[${ts()}] ${icon}  ${msg}`);

let totalTokensIn  = 0;
let totalTokensOut = 0;
let totalRequests  = 0;
let notesCreated   = 0;

function request(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const lib = parsed.protocol === 'https:' ? https : http;
    const reqOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: options.headers || {},
      rejectUnauthorized: false
    };
    const req = lib.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({
        ok: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode,
        text: () => data,
        json: () => JSON.parse(data)
      }));
    });
    req.on('error', reject);
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

// ─── Rate limit ───────────────────────────────────────────────────
let reqs = [];
const rateLimit = (req, res, next) => {
  const now = Date.now();
  reqs = reqs.filter(t => now - t < 60000);
  if (reqs.length >= 30) {
    log('🚫', 'Rate limit atingido');
    return res.status(429).json({ error: 'Muitas requisições. Aguarde um momento.' });
  }
  reqs.push(now);
  next();
};

// ─── Auth Obsidian ────────────────────────────────────────────────
const obsidianAuth = (req, res, next) => {
  const key = req.headers['x-obsidian-key'];
  if (!key) return res.status(401).json({ error: 'Chave do Obsidian não informada' });
  req.obsidianKey = key;
  req.obsidianPort = req.headers['x-obsidian-port'] || process.env.OBSIDIAN_PORT || '27124';
  next();
};

// ─── Config ───────────────────────────────────────────────────────
app.get('/config', (req, res) => {
  res.json({
    obsidianKey: process.env.OBSIDIAN_API_KEY || '',
    port: process.env.OBSIDIAN_PORT || '27124'
  });
});

// ═══════════════════════════════════════════════════════════════════
// TEMPLATES DE RPG
// ═══════════════════════════════════════════════════════════════════

const TEMPLATES = {
  npc: {
    label: 'NPC',
    folder: 'RPG/NPCs',
    icon: '🧑',
    systemPrompt: `Você é um assistente especializado em RPG de mesa. Crie um NPC detalhado e interessante.
Responda APENAS com um JSON válido neste formato exato (sem markdown, sem texto extra):
{
  "nome": "Nome completo do NPC",
  "titulo": "Título ou apelido (opcional)",
  "raca": "Raça/espécie",
  "classe": "Classe ou profissão",
  "idade": "Idade aproximada",
  "aparencia": "Descrição física marcante em 2-3 frases",
  "personalidade": "Traços de personalidade principais em 2-3 frases",
  "motivacao": "O que ele mais quer/teme",
  "segredo": "Um segredo que ele guarda",
  "ganchos": ["Gancho de plot 1", "Gancho de plot 2"],
  "relacionamentos": ["Nome de entidade relacionada 1", "Nome de entidade relacionada 2"],
  "tags": ["tag1", "tag2", "tag3"]
}`,
    toMarkdown: (data, contexto) => {
      const links = (data.relacionamentos || []).map(r => `[[${r}]]`).join(', ');
      return `---
tipo: npc
tags: [${(data.tags || []).join(', ')}]
criado: ${new Date().toISOString().split('T')[0]}
---

# ${data.nome}${data.titulo ? ` — *${data.titulo}*` : ''}

## Identidade
- **Raça:** ${data.raca}
- **Classe/Profissão:** ${data.classe}
- **Idade:** ${data.idade}

## Aparência
${data.aparencia}

## Personalidade
${data.personalidade}

## Motivação & Conflito
${data.motivacao}

## Segredo
> ${data.segredo}

## Ganchos de Plot
${(data.ganchos || []).map(g => `- ${g}`).join('\n')}

## Relacionamentos
${links || '_Nenhum ainda_'}

---
*Parte da campanha · [[_contexto_campanha]]*
`;
    }
  },

  local: {
    label: 'Local',
    folder: 'RPG/Locais',
    icon: '🗺️',
    systemPrompt: `Você é um assistente especializado em RPG de mesa. Crie um local/ambiente detalhado e evocativo.
Responda APENAS com um JSON válido neste formato exato (sem markdown, sem texto extra):
{
  "nome": "Nome do local",
  "tipo": "Tipo (cidade, dungeon, taverna, floresta, etc.)",
  "regiao": "Região onde fica",
  "descricao": "Descrição atmosférica em 3-4 frases",
  "perigos": ["Perigo 1", "Perigo 2"],
  "tesouro": "O que pode ser encontrado aqui (itens, informações, aliados)",
  "historia": "Breve história ou lenda do local",
  "pncs_presentes": ["Nome de NPC 1", "Nome de NPC 2"],
  "relacionamentos": ["Nome de entidade relacionada 1", "Nome de entidade relacionada 2"],
  "tags": ["tag1", "tag2", "tag3"]
}`,
    toMarkdown: (data, contexto) => {
      const links = (data.relacionamentos || []).map(r => `[[${r}]]`).join(', ');
      const npcs = (data.pncs_presentes || []).map(n => `[[${n}]]`).join(', ');
      return `---
tipo: local
tags: [${(data.tags || []).join(', ')}]
criado: ${new Date().toISOString().split('T')[0]}
---

# ${data.nome}
**Tipo:** ${data.tipo} · **Região:** ${data.regiao}

## Descrição
${data.descricao}

## Perigos
${(data.perigos || []).map(p => `- ⚠️ ${p}`).join('\n')}

## O que há aqui
${data.tesouro}

## História & Lenda
${data.historia}

## NPCs Presentes
${npcs || '_Nenhum ainda_'}

## Conexões
${links || '_Nenhum ainda_'}

---
*Parte da campanha · [[_contexto_campanha]]*
`;
    }
  },

  fracao: {
    label: 'Fração/Facção',
    folder: 'RPG/Fracoes',
    icon: '⚔️',
    systemPrompt: `Você é um assistente especializado em RPG de mesa. Crie uma facção/organização rica e com motivações claras.
Responda APENAS com um JSON válido neste formato exato (sem markdown, sem texto extra):
{
  "nome": "Nome da facção",
  "tipo": "Tipo (guilda, culto, reino, gangue, ordem, etc.)",
  "lema": "Lema ou motto",
  "objetivo": "Objetivo principal",
  "metodos": "Como operam, que meios usam",
  "lider": "Nome do líder",
  "membros_notaveis": ["Membro 1", "Membro 2"],
  "base": "Onde estão sediados",
  "recursos": "Que recursos/poder possuem",
  "relacao_grupo": "Como se relacionam com os jogadores (aliado/neutro/inimigo/desconhecido)",
  "relacionamentos": ["Nome de facção ou NPC relacionado 1", "Nome de entidade 2"],
  "tags": ["tag1", "tag2", "tag3"]
}`,
    toMarkdown: (data, contexto) => {
      const links = (data.relacionamentos || []).map(r => `[[${r}]]`).join(', ');
      const membros = (data.membros_notaveis || []).map(m => `[[${m}]]`).join(', ');
      return `---
tipo: fracao
tags: [${(data.tags || []).join(', ')}]
criado: ${new Date().toISOString().split('T')[0]}
---

# ${data.nome}
**Tipo:** ${data.tipo}
> *"${data.lema}"*

## Objetivo
${data.objetivo}

## Métodos
${data.metodos}

## Liderança & Membros
- **Líder:** [[${data.lider}]]
- **Notáveis:** ${membros || '_Nenhum ainda_'}
- **Base:** [[${data.base}]]

## Recursos & Poder
${data.recursos}

## Relação com o Grupo
${data.relacao_grupo}

## Alianças & Rivalidades
${links || '_Nenhum ainda_'}

---
*Parte da campanha · [[_contexto_campanha]]*
`;
    }
  },

  sessao: {
    label: 'Sessão',
    folder: 'RPG/Sessoes',
    icon: '📅',
    systemPrompt: `Você é um assistente especializado em RPG de mesa. Crie um resumo estruturado de sessão.
Responda APENAS com um JSON válido neste formato exato (sem markdown, sem texto extra):
{
  "titulo": "Título épico da sessão",
  "numero": "Número da sessão (ex: 07)",
  "resumo": "Resumo narrativo em 3-5 frases",
  "decisoes": ["Decisão importante dos jogadores 1", "Decisão 2"],
  "revelacoes": ["Revelação de lore 1", "Revelação 2"],
  "consequencias": ["Consequência gerada 1", "Consequência 2"],
  "personagens_envolvidos": ["Nome 1", "Nome 2"],
  "locais_visitados": ["Local 1", "Local 2"],
  "proximos_ganchos": ["Gancho para próxima sessão 1", "Gancho 2"],
  "tags": ["tag1", "tag2", "tag3"]
}`,
    toMarkdown: (data, contexto) => {
      const pcs = (data.personagens_envolvidos || []).map(p => `[[${p}]]`).join(', ');
      const locais = (data.locais_visitados || []).map(l => `[[${l}]]`).join(', ');
      return `---
tipo: sessao
numero: ${data.numero || '?'}
tags: [${(data.tags || []).join(', ')}]
criado: ${new Date().toISOString().split('T')[0]}
---

# Sessão ${data.numero || '?'} — ${data.titulo}

## Resumo
${data.resumo}

## Decisões dos Jogadores
${(data.decisoes || []).map(d => `- ✅ ${d}`).join('\n')}

## Revelações de Lore
${(data.revelacoes || []).map(r => `- 💡 ${r}`).join('\n')}

## Consequências
${(data.consequencias || []).map(c => `- ⚡ ${c}`).join('\n')}

## Envolvidos
- **Personagens:** ${pcs || '_Nenhum_'}
- **Locais:** ${locais || '_Nenhum_'}

## Ganchos para Próxima Sessão
${(data.proximos_ganchos || []).map(g => `- 🎣 ${g}`).join('\n')}

---
*Parte da campanha · [[_contexto_campanha]]*
`;
    }
  },

  item: {
    label: 'Item/Artefato',
    folder: 'RPG/Itens',
    icon: '🗡️',
    systemPrompt: `Você é um assistente especializado em RPG de mesa. Crie um item ou artefato memorável.
Responda APENAS com um JSON válido neste formato exato (sem markdown, sem texto extra):
{
  "nome": "Nome do item",
  "tipo": "Tipo (arma, armadura, poção, artefato, etc.)",
  "raridade": "Raridade (comum, incomum, raro, muito raro, lendário)",
  "aparencia": "Como o item parece fisicamente",
  "historia": "Origem e história do item",
  "propriedades": ["Propriedade/efeito 1", "Propriedade/efeito 2"],
  "maldição": "Maldição ou custo de usar (pode ser 'Nenhuma')",
  "portador_atual": "Quem possui atualmente (pode ser 'Desconhecido')",
  "relacionamentos": ["Nome de NPC ou local relacionado 1", "Nome de entidade 2"],
  "tags": ["tag1", "tag2", "tag3"]
}`,
    toMarkdown: (data, contexto) => {
      const links = (data.relacionamentos || []).map(r => `[[${r}]]`).join(', ');
      return `---
tipo: item
raridade: ${data.raridade}
tags: [${(data.tags || []).join(', ')}]
criado: ${new Date().toISOString().split('T')[0]}
---

# ${data.nome}
**Tipo:** ${data.tipo} · **Raridade:** ${data.raridade}

## Aparência
${data.aparencia}

## História
${data.historia}

## Propriedades
${(data.propriedades || []).map(p => `- ✨ ${p}`).join('\n')}

## Maldição / Custo
> ${data.maldição}

## Portador Atual
[[${data.portador_atual}]]

## Conexões
${links || '_Nenhum ainda_'}

---
*Parte da campanha · [[_contexto_campanha]]*
`;
    }
  }
};

// ═══════════════════════════════════════════════════════════════════
// MEMÓRIA — busca contexto comprimido do vault
// ═══════════════════════════════════════════════════════════════════

async function buscarContexto(obsidianKey, obsidianPort) {
  try {
    const r = await request(
      `https://localhost:${obsidianPort}/vault/RPG/_contexto_campanha.md`,
      { headers: { 'Authorization': `Bearer ${obsidianKey}` } }
    );
    if (r.ok) {
      const texto = r.text();
      // Extrai só o bloco de contexto, ignora histórico longo
      const match = texto.match(/## Estado Atual([\s\S]*?)(?=##|$)/);
      return match ? match[0].trim() : texto.slice(0, 1500);
    }
  } catch (e) {
    log('⚠️ ', `Contexto não encontrado: ${e.message}`);
  }
  return '';
}

// Atualiza o arquivo de contexto comprimido da campanha
async function atualizarContexto(obsidianKey, obsidianPort, tipo, nomeNota, dadosJSON) {
  try {
    // Busca contexto atual
    let contextoAtual = '';
    const r = await request(
      `https://localhost:${obsidianPort}/vault/RPG/_contexto_campanha.md`,
      { headers: { 'Authorization': `Bearer ${obsidianKey}` } }
    );
    if (r.ok) contextoAtual = r.text();

    // Extrai listas existentes por tipo
    const linhas = contextoAtual.split('\n');
    const secoes = { npc: [], local: [], fracao: [], sessao: [], item: [] };

    let secaoAtual = null;
    for (const linha of linhas) {
      if (linha.includes('### NPCs')) secaoAtual = 'npc';
      else if (linha.includes('### Locais')) secaoAtual = 'local';
      else if (linha.includes('### Facções')) secaoAtual = 'fracao';
      else if (linha.includes('### Sessões')) secaoAtual = 'sessao';
      else if (linha.includes('### Itens')) secaoAtual = 'item';
      else if (linha.startsWith('### ')) secaoAtual = null;
      else if (secaoAtual && linha.startsWith('- ')) {
        secoes[secaoAtual].push(linha);
      }
    }

    // Adiciona nova entrada (evita duplicatas)
    const novaLinha = gerarLinhaContexto(tipo, nomeNota, dadosJSON);
    if (novaLinha && !secoes[tipo].some(l => l.includes(`[[${nomeNota}]]`))) {
      secoes[tipo].push(novaLinha);
    }

    // Extrai missão atual se existir
    const missaoMatch = contextoAtual.match(/\*\*Missão atual:\*\* (.+)/);
    const missaoAtual = missaoMatch ? missaoMatch[1] : '_Não definida_';
    const grupoMatch = contextoAtual.match(/\*\*Grupo:\*\* (.+)/);
    const grupoAtual = grupoMatch ? grupoMatch[1] : '_Não definido_';

    const novoContexto = `# Contexto da Campanha
*Atualizado automaticamente · última nota: [[${nomeNota}]]*

## Estado Atual
- **Missão atual:** ${missaoAtual}
- **Grupo:** ${grupoAtual}

## Entidades

### NPCs
${secoes.npc.join('\n') || '_Nenhum ainda_'}

### Locais
${secoes.local.join('\n') || '_Nenhum ainda_'}

### Facções
${secoes.fracao.join('\n') || '_Nenhuma ainda_'}

### Itens Notáveis
${secoes.item.join('\n') || '_Nenhum ainda_'}

### Sessões
${secoes.sessao.join('\n') || '_Nenhuma ainda_'}
`;

    const content = novoContexto;
    await request(
      `https://localhost:${obsidianPort}/vault/RPG/_contexto_campanha.md`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${obsidianKey}`,
          'Content-Type': 'text/markdown',
          'Content-Length': Buffer.byteLength(content)
        }
      },
      content
    );

    log('🧠', `Contexto da campanha atualizado com "${nomeNota}"`);
  } catch (e) {
    log('⚠️ ', `Falha ao atualizar contexto: ${e.message}`);
  }
}

function gerarLinhaContexto(tipo, nomeNota, dados) {
  switch (tipo) {
    case 'npc':
      return `- [[${nomeNota}]] — ${dados.raca || ''} ${dados.classe || ''}, *${(dados.motivacao || '').slice(0, 60)}...*`;
    case 'local':
      return `- [[${nomeNota}]] — ${dados.tipo || ''} em ${dados.regiao || ''}`;
    case 'fracao':
      return `- [[${nomeNota}]] — ${dados.tipo || ''}, líder: [[${dados.lider || '?'}]]`;
    case 'sessao':
      return `- [[${nomeNota}]] — Sessão ${dados.numero || '?'}: ${dados.titulo || ''}`;
    case 'item':
      return `- [[${nomeNota}]] — ${dados.raridade || ''} ${dados.tipo || ''}`;
    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════════════════
// GERAÇÃO VIA GROQ COM TEMPLATE
// ═══════════════════════════════════════════════════════════════════

app.post('/api/gerar/:tipo', obsidianAuth, rateLimit, async (req, res) => {
  const { tipo } = req.params;
  const template = TEMPLATES[tipo];

  if (!template) {
    return res.status(400).json({ error: `Tipo inválido. Use: ${Object.keys(TEMPLATES).join(', ')}` });
  }

  const { prompt = '', salvar = false } = req.body;
  totalRequests++;

  log('🎲', `Gerando ${template.label} — "${prompt.slice(0, 60)}..."`);

  // Busca contexto da campanha para enriquecer a geração
  const contexto = await buscarContexto(req.obsidianKey, req.obsidianPort);
  const contextoPart = contexto
    ? `\n\nCONTEXTO DA CAMPANHA (use para criar conexões coerentes):\n${contexto}`
    : '';

  const systemFinal = template.systemPrompt + contextoPart;

  try {
    const bodyStr = JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 1000,
      messages: [
        { role: 'system', content: systemFinal },
        { role: 'user', content: prompt || `Crie um(a) ${template.label} interessante para uma campanha de RPG de fantasia.` }
      ]
    });

    const start = Date.now();
    const r = await request('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      }
    }, bodyStr);

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    const data = r.json();

    if (!r.ok) {
      log('❌', `Erro Groq: ${data.error?.message}`);
      return res.status(r.status).json({ error: data.error?.message || 'Erro na API Groq' });
    }

    const tokIn  = data.usage?.prompt_tokens    || 0;
    const tokOut = data.usage?.completion_tokens || 0;
    totalTokensIn  += tokIn;
    totalTokensOut += tokOut;
    log('✅', `${template.label} gerado em ${elapsed}s | ${tokIn}+${tokOut} tokens`);

    // Parse do JSON retornado
    let dadosJSON = {};
    try {
      const rawText = data.choices[0].message.content.trim();
      const clean = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      dadosJSON = JSON.parse(clean);
    } catch (e) {
      log('⚠️ ', `Falha ao parsear JSON do modelo: ${e.message}`);
      return res.status(500).json({ error: 'Modelo não retornou JSON válido', raw: data.choices[0].message.content });
    }

    // Gera markdown via template
    const markdown = template.toMarkdown(dadosJSON, contexto);
    const nomeBase = (dadosJSON.nome || `${tipo}_${Date.now()}`).replace(/[/\\:*?"<>|]/g, '_');
    const nomeArquivo = `${template.folder}/${nomeBase}.md`;

    // Salva no Obsidian se solicitado
    if (salvar) {
      const content = markdown;
      // Encoda cada segmento separadamente para preservar as barras de pasta
      const vaultPath = nomeArquivo.split('/').map(encodeURIComponent).join('/');
      const saveR = await request(
        `https://localhost:${req.obsidianPort}/vault/${vaultPath}`,
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${req.obsidianKey}`,
            'Content-Type': 'text/markdown',
            'Content-Length': Buffer.byteLength(content)
          }
        },
        content
      );

      if (saveR.ok) {
        notesCreated++;
        log('📝', `Nota "${nomeArquivo}" salva!`);
        await atualizarContexto(req.obsidianKey, req.obsidianPort, tipo, dadosJSON.nome, dadosJSON);
      } else {
        const errBody = saveR.text();
        log('⚠️ ', `Falha ao salvar nota — status ${saveR.status} — ${errBody}`);
      }
    }

    res.json({
      dados: dadosJSON,
      markdown,
      arquivo: nomeArquivo,
      salvo: salvar,
      tokens: { entrada: tokIn, saida: tokOut }
    });

  } catch (e) {
    log('❌', `Falha: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// PLANOS DE CASCATA
// ═══════════════════════════════════════════════════════════════════

const PLANOS_CASCATA = {
  npc: [
    { tipo: 'local',  instrucao: (ctx) => `Crie o local onde este NPC vive ou trabalha. Contexto: ${ctx}` },
    { tipo: 'fracao', instrucao: (ctx) => `Crie a facção à qual este NPC pertence ou rivaliza. Contexto: ${ctx}` },
    { tipo: 'item',   instrucao: (ctx) => `Crie um item especial que este NPC possui ou deseja. Contexto: ${ctx}` },
  ],
  local: [
    { tipo: 'npc',    instrucao: (ctx) => `Crie o NPC mais importante que habita este local. Contexto: ${ctx}` },
    { tipo: 'npc',    instrucao: (ctx) => `Crie um segundo NPC secundário ligado a este local. Contexto: ${ctx}` },
    { tipo: 'item',   instrucao: (ctx) => `Crie um item ou artefato encontrado neste local. Contexto: ${ctx}` },
  ],
  fracao: [
    { tipo: 'npc',    instrucao: (ctx) => `Crie o líder desta facção como NPC detalhado. Contexto: ${ctx}` },
    { tipo: 'npc',    instrucao: (ctx) => `Crie um agente ou rival da facção. Contexto: ${ctx}` },
    { tipo: 'local',  instrucao: (ctx) => `Crie a sede ou território principal desta facção. Contexto: ${ctx}` },
  ],
  sessao: [
    { tipo: 'npc',    instrucao: (ctx) => `Crie o NPC mais importante que apareceu nesta sessão. Contexto: ${ctx}` },
    { tipo: 'local',  instrucao: (ctx) => `Crie o local mais importante visitado nesta sessão. Contexto: ${ctx}` },
    { tipo: 'item',   instrucao: (ctx) => `Crie um item relevante que surgiu nesta sessão. Contexto: ${ctx}` },
  ],
  item: [
    { tipo: 'npc',    instrucao: (ctx) => `Crie o criador ou portador original deste item como NPC. Contexto: ${ctx}` },
    { tipo: 'local',  instrucao: (ctx) => `Crie o local de origem ou onde este item foi encontrado. Contexto: ${ctx}` },
    { tipo: 'fracao', instrucao: (ctx) => `Crie uma facção que busca ou protege este item. Contexto: ${ctx}` },
  ],
};

// ─── Helper: gera + salva uma entidade ───────────────────────────
async function gerarEntidade({ tipo, promptUsuario, obsidianKey, obsidianPort, salvar = true }) {
  const template = TEMPLATES[tipo];
  const contexto = await buscarContexto(obsidianKey, obsidianPort);
  const systemFinal = template.systemPrompt + (contexto ? `\n\nCONTEXTO DA CAMPANHA:\n${contexto}` : '');

  const bodyStr = JSON.stringify({
    model: 'llama-3.3-70b-versatile',
    max_tokens: 1000,
    messages: [
      { role: 'system', content: systemFinal },
      { role: 'user',   content: promptUsuario }
    ]
  });

  const r = await request('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr)
    }
  }, bodyStr);

  const data = r.json();
  if (!r.ok) throw new Error(data.error?.message || 'Erro Groq');

  totalTokensIn  += data.usage?.prompt_tokens    || 0;
  totalTokensOut += data.usage?.completion_tokens || 0;
  totalRequests++;

  const rawText   = data.choices[0].message.content.trim();
  const clean     = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const dadosJSON = JSON.parse(clean);

  const markdown    = template.toMarkdown(dadosJSON, contexto);
  const nomeBase    = (dadosJSON.nome || dadosJSON.titulo || `${tipo}_${Date.now()}`).replace(/[/\\:*?"<>|]/g, '_');
  const nomeArquivo = `${template.folder}/${nomeBase}.md`;

  if (salvar) {
    const vaultPath = nomeArquivo.split('/').map(encodeURIComponent).join('/');
    const saveR = await request(
      `https://localhost:${obsidianPort}/vault/${vaultPath}`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${obsidianKey}`,
          'Content-Type': 'text/markdown',
          'Content-Length': Buffer.byteLength(markdown)
        }
      },
      markdown
    );
    if (saveR.ok) {
      notesCreated++;
      await atualizarContexto(obsidianKey, obsidianPort, tipo, dadosJSON.nome || dadosJSON.titulo, dadosJSON);
    } else {
      log('⚠️ ', `Cascata: falha ao salvar "${nomeArquivo}" — ${saveR.status}: ${saveR.text()}`);
    }
  }

  return { tipo, dadosJSON, markdown, arquivo: nomeArquivo };
}

// ─── Rota de cascata via SSE ──────────────────────────────────────
app.post('/api/cascata', obsidianAuth, async (req, res) => {
  const { tipo, prompt = '', salvar = true } = req.body;

  if (!TEMPLATES[tipo]) {
    return res.status(400).json({ error: `Tipo inválido: ${tipo}` });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (evento, dados) =>
    res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);

  const plano = PLANOS_CASCATA[tipo] || [];
  const total = 1 + plano.length;

  log('🌊', `Cascata: ${tipo} + ${plano.length} derivadas`);
  send('inicio', { total, tipo });

  try {
    // 1. Gera entidade raiz
    send('progresso', { index: 0, total, tipo, label: TEMPLATES[tipo].label });
    const raiz = await gerarEntidade({
      tipo,
      promptUsuario: prompt || `Crie um(a) ${TEMPLATES[tipo].label} interessante para uma campanha de fantasia.`,
      obsidianKey: req.obsidianKey,
      obsidianPort: req.obsidianPort,
      salvar
    });
    send('entidade', { index: 0, ...raiz });
    log('✅', `Raiz: ${raiz.dadosJSON.nome || raiz.dadosJSON.titulo}`);

    // 2. Gera derivadas em sequência, passando contexto da raiz
    const nomeRaiz     = raiz.dadosJSON.nome || raiz.dadosJSON.titulo || tipo;
    const contextoRaiz = `Entidade raiz — Nome: "${nomeRaiz}". Dados: ${JSON.stringify(raiz.dadosJSON).slice(0, 500)}`;

    for (let i = 0; i < plano.length; i++) {
      const passo = plano[i];
      send('progresso', { index: i + 1, total, tipo: passo.tipo, label: TEMPLATES[passo.tipo].label });
      try {
        const derivada = await gerarEntidade({
          tipo: passo.tipo,
          promptUsuario: passo.instrucao(contextoRaiz),
          obsidianKey: req.obsidianKey,
          obsidianPort: req.obsidianPort,
          salvar
        });
        send('entidade', { index: i + 1, ...derivada });
        log('✅', `Derivada ${i + 1}: ${derivada.dadosJSON.nome || derivada.dadosJSON.titulo}`);
      } catch (e) {
        log('❌', `Derivada ${i + 1} falhou: ${e.message}`);
        send('erro_parcial', { index: i + 1, tipo: passo.tipo, erro: e.message });
      }
    }

    send('fim', { total, salvo: salvar });
    log('🏁', `Cascata concluída — ${total} entidades`);
  } catch (e) {
    log('❌', `Cascata falhou: ${e.message}`);
    send('erro', { mensagem: e.message });
  }

  res.end();
});

// ═══════════════════════════════════════════════════════════════════
// CHAT LIVRE (mantido do original, com contexto injetado)
// ═══════════════════════════════════════════════════════════════════

app.post('/api/chat', rateLimit, async (req, res) => {
  const { messages = [], system = '', max_tokens = 1500, obsidianKey, obsidianPort: obsPort } = req.body;
  totalRequests++;

  // Injeta contexto da campanha se chave disponível
  let contextoExtra = '';
  if (obsidianKey) {
    const porto = obsPort || process.env.OBSIDIAN_PORT || '27124';
    contextoExtra = await buscarContexto(obsidianKey, porto);
  }

  const systemFinal = [
    system,
    contextoExtra ? `\nCONTEXTO DA CAMPANHA:\n${contextoExtra}` : ''
  ].filter(Boolean).join('\n');

  const groqMessages = systemFinal
    ? [{ role: 'system', content: systemFinal }, ...messages]
    : messages;

  log('💬', `Req #${totalRequests} — ${groqMessages.length} mensagens`);

  try {
    const start = Date.now();
    const bodyStr = JSON.stringify({ model: 'llama-3.3-70b-versatile', max_tokens, messages: groqMessages });

    const r = await request('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      }
    }, bodyStr);

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    const data = r.json();

    if (!r.ok) {
      log('❌', `Erro Groq: ${data.error?.message}`);
      return res.status(r.status).json({ error: data.error?.message || 'Erro na API Groq' });
    }

    const tokIn  = data.usage?.prompt_tokens    || 0;
    const tokOut = data.usage?.completion_tokens || 0;
    totalTokensIn  += tokIn;
    totalTokensOut += tokOut;

    log('✅', `Resposta em ${elapsed}s | ${tokIn}+${tokOut} tokens`);
    res.json(data);
  } catch (e) {
    log('❌', `Falha: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// OBSIDIAN — rotas originais mantidas
// ═══════════════════════════════════════════════════════════════════

app.get('/obsidian/', obsidianAuth, async (req, res) => {
  log('🔌', `Testando conexão com Obsidian na porta ${req.obsidianPort}...`);
  try {
    const r = await request(`https://localhost:${req.obsidianPort}/`, {
      headers: { 'Authorization': `Bearer ${req.obsidianKey}` }
    });
    if (r.ok) log('✅', `Obsidian conectado! (porta ${req.obsidianPort})`);
    else log('⚠️ ', `Obsidian respondeu com status ${r.status}`);
    res.json({ ok: r.ok, status: r.status });
  } catch (e) {
    log('❌', `Obsidian inacessível: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

app.put('/obsidian/vault/:filename', obsidianAuth, rateLimit, async (req, res) => {
  const { filename } = req.params;
  const content = req.body.toString();
  log('📝', `Salvando nota: "${filename}"`);
  try {
    const r = await request(
      `https://localhost:${req.obsidianPort}/vault/${encodeURIComponent(filename)}`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${req.obsidianKey}`,
          'Content-Type': 'text/markdown',
          'Content-Length': Buffer.byteLength(content)
        }
      },
      content
    );
    if (r.ok) {
      notesCreated++;
      log('✅', `Nota "${filename}" criada! Total: ${notesCreated}`);
    } else {
      log('⚠️ ', `Falha ao salvar "${filename}" — status ${r.status}`);
    }
    res.json({ success: r.ok, status: r.status });
  } catch (e) {
    log('❌', `Erro ao salvar nota: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

// ─── Start ────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('\n┌─────────────────────────────────────────┐');
  console.log('│  🚀  Obsidian RPG Assistant              │');
  console.log(`│  🌐  http://localhost:${PORT}              │`);
  console.log('│  🤖  Modelo: llama-3.3-70b-versatile     │');
  console.log('│  🎲  Templates: NPC, Local, Facção,      │');
  console.log('│      Sessão, Item                        │');
  console.log('└─────────────────────────────────────────┘\n');

  if (!process.env.GROQ_API_KEY)     log('⚠️ ', 'GROQ_API_KEY não configurada no .env!');
  if (!process.env.OBSIDIAN_API_KEY) log('💡', 'OBSIDIAN_API_KEY não definida — configure pela interface.');
  console.log('');
});
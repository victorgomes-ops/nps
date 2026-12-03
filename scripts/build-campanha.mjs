#!/usr/bin/env node
// Grava a "Campanha Atual" OFICIAL (a lista validada pelo Victor) dentro do index.html,
// pra aba aparecer pronta pra todo mundo, sem depender do navegador de quem validou.
//
// A aba Campanha Atual do site é só uma prévia: o "Validar sorteio" guarda a seleção
// na memória do navegador e ela some ao recarregar. Quando o Victor fecha a lista,
// ele manda o CSV exportado do próprio app (botão "Exportar CSV": colunas
// Nome Fantasia;Nome Projeto;...;Aplicação) ou um print, e este script casa cada
// linha com o registro do `currentSorteio` (de onde vêm gerente, scrum e parcela) e
// escreve a linha `let currentCampanhaAtual = {...}`.
//
// Uso:
//   node scripts/build-campanha.mjs <lista.csv> [index.html] [--validado-em=AAAA-MM-DDTHH:mm]
//
// A lista precisa ter as colunas "Nome Projeto" e "Aplicação" ("NPS Aleatório" ou
// "NPS Término"); "Nome Fantasia" é opcional e só desempata projetos com o mesmo nome.
// Separador ';' ou ','. A hora de --validado-em é a local (Fortaleza).
// Falha (sem gravar nada) se alguma linha não achar o projeto no sorteio atual.

import fs from 'node:fs';

function normaliza(s) {
  return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

function parseCsv(texto) {
  const t = texto.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((x) => x.trim() !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.some((x) => x.trim() !== '')) linhas.push(linha);
  return linhas;
}

function substituiLinha(html, prefixo, novoConteudo) {
  const linhas = html.split('\n');
  const idx = linhas.findIndex((l) => l.startsWith(prefixo));
  if (idx === -1) throw new Error(`linha com prefixo "${prefixo}" não encontrada no index.html`);
  linhas[idx] = novoConteudo;
  return linhas.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const opcoes = args.filter((a) => a.startsWith('--'));
  const [listaPath, indexPath = 'index.html'] = args.filter((a) => !a.startsWith('--'));
  if (!listaPath) {
    console.error('Uso: node scripts/build-campanha.mjs <lista.csv> [index.html] [--validado-em=AAAA-MM-DDTHH:mm]');
    process.exit(1);
  }
  const validadoOpt = (opcoes.find((o) => o.startsWith('--validado-em=')) || '').split('=')[1];
  const validadoEm = validadoOpt ? new Date(validadoOpt) : new Date();
  if (Number.isNaN(validadoEm.getTime())) throw new Error(`--validado-em inválido: ${validadoOpt}`);

  const html = fs.readFileSync(indexPath, 'utf8');
  const m = html.match(/^let currentSorteio = (\{.*\});$/m);
  if (!m) throw new Error('currentSorteio não encontrado no index.html (rode build-sorteio.mjs antes)');
  const sorteio = JSON.parse(m[1]);

  const linhas = parseCsv(fs.readFileSync(listaPath, 'utf8'));
  const cab = linhas[0].map((c) => normaliza(c));
  const iProj = cab.indexOf('NOME PROJETO');
  const iApl = cab.indexOf('APLICACAO');
  const iFant = cab.indexOf('NOME FANTASIA');
  if (iProj === -1 || iApl === -1) throw new Error('a lista precisa das colunas "Nome Projeto" e "Aplicação"');

  const pool = [...sorteio.aleatorios, ...sorteio.termino];
  const aleatorio = [], termino = [], faltando = [];
  const usados = new Set();
  for (const l of linhas.slice(1)) {
    const proj = normaliza(l[iProj]);
    const apl = normaliza(l[iApl]);
    let cands = pool.filter((r) => normaliza(r.nomeProjeto) === proj && normaliza(r.aplicacao) === apl && !usados.has(r));
    if (cands.length > 1 && iFant !== -1) {
      const porFant = cands.filter((r) => normaliza(r.nomeFantasia) === normaliza(l[iFant]));
      if (porFant.length) cands = porFant;
    }
    if (!cands.length) { faltando.push(`${l[iProj]} (${l[iApl]})`); continue; }
    const r = cands[0];
    usados.add(r);
    const { temSenior, ...registro } = r; // temSenior só serve pra separar as tabelas do sorteio
    (r.aplicacao === 'NPS Aleatório' ? aleatorio : termino).push(registro);
  }
  if (faltando.length) {
    console.error(`Não achei no sorteio de ${sorteio.campanha}:\n  - ${faltando.join('\n  - ')}`);
    console.error('Nada foi gravado. Se o pool mudou, o projeto pode ter saído do sorteio atual.');
    process.exit(1);
  }

  const campanha = {
    campanha: sorteio.campanha,
    oficial: true,
    validadoEm: validadoEm.toISOString(),
    aleatorio,
    termino,
  };
  const todos = [...aleatorio, ...termino];
  const clientes = new Set(todos.map((r) => normaliza(r.nomeFantasia)));
  const valor = todos.reduce((s, r) => s + (r.parcela || 0), 0);

  const novo = substituiLinha(html, 'let currentCampanhaAtual = ', `let currentCampanhaAtual = ${JSON.stringify(campanha)};`);
  fs.writeFileSync(indexPath, novo, 'utf8');

  console.log(`Campanha Atual — ${campanha.campanha} gravada em ${indexPath}`);
  console.log(`  ${aleatorio.length} NPS Aleatório + ${termino.length} NPS Término = ${todos.length} projetos | ${clientes.size} clientes`);
  console.log(`  Valor total: R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`  Validada em ${validadoEm.toLocaleString('pt-BR')}`);
}

main();

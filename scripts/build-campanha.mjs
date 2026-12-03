#!/usr/bin/env node
// Grava a "Campanha Atual" OFICIAL (a lista validada pelo Victor) dentro do index.html,
// pra aba aparecer pronta pra todo mundo, sem depender do navegador de quem validou.
//
// A aba Campanha Atual do site é só uma prévia: o "Validar sorteio" guarda a seleção
// na memória do navegador e ela some ao recarregar. Quando o Victor fecha a lista,
// ele manda o XLSX exportado do próprio app (botão "Exportar XLSX": 1ª aba com as colunas
// Nome Fantasia, Nome Projeto, ..., Aplicação; um CSV com as mesmas colunas também serve)
// ou um print, e este script casa cada
// linha com o registro do `currentSorteio` (de onde vêm gerente, scrum e parcela) e
// escreve a linha `let currentCampanhaAtual = {...}`.
//
// Linhas com Aplicação "Cancelamento" (clientes que cancelaram no ano e não
// responderam NPS) NÃO vêm do sorteio: o projeto já está inativo e fora do pool. Elas
// são gravadas exatamente como estão na lista, então precisam trazer as colunas
// "Gerente de Projeto", "Scrum Master" e "Parcela" (ex: 11876,08). Se o cliente já está
// na campanha como Aleatório/Término, a linha de Cancelamento é pulada (o mesmo cliente
// não é pesquisado duas vezes nem soma o valor em dobro) e o script avisa.
//
// Uso:
//   node scripts/build-campanha.mjs <lista.xlsx|csv> [<outra-lista.xlsx|csv> ...] [index.html] [--validado-em=AAAA-MM-DDTHH:mm]
//
// As listas (XLSX: lê só a primeira aba) precisam ter as colunas "Nome Projeto" e "Aplicação" ("NPS Aleatório",
// "NPS Término" ou "Cancelamento"); "Nome Fantasia" é opcional e só desempata projetos
// com o mesmo nome. Separador ';' ou ','. A hora de --validado-em é a local (Fortaleza).
// Falha (sem gravar nada) se alguma linha de sorteio não achar o projeto no sorteio atual.

import fs from 'node:fs';
import XLSX from 'xlsx';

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

// Lê a primeira aba de um XLSX como matriz de texto (mesmo formato que o parseCsv devolve).
// Parcela numérica vira "11876.08", que o parseParcela entende.
function leXlsx(caminho) {
  const wb = XLSX.readFile(caminho);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
  return linhas.map((l) => l.map((c) => (c === null || c === undefined ? '' : c.toString())));
}

function leLista(caminho) {
  return /\.xlsx?$/i.test(caminho) ? leXlsx(caminho) : parseCsv(fs.readFileSync(caminho, 'utf8'));
}

// "R$ 11.876,08" / "11876,08" / "11876.08" -> 11876.08
function parseParcela(txt) {
  let s = (txt || '').toString().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  if (Number.isNaN(n)) throw new Error(`parcela inválida: "${txt}"`);
  return n;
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
  const posicionais = args.filter((a) => !a.startsWith('--'));
  const listas = posicionais.filter((a) => /\.(csv|xlsx?)$/i.test(a));
  const indexPath = posicionais.find((a) => /\.html?$/i.test(a)) || 'index.html';
  if (!listas.length) {
    console.error('Uso: node scripts/build-campanha.mjs <lista.xlsx|csv> [<outra-lista.xlsx|csv> ...] [index.html] [--validado-em=AAAA-MM-DDTHH:mm]');
    process.exit(1);
  }
  const validadoOpt = (opcoes.find((o) => o.startsWith('--validado-em=')) || '').split('=')[1];
  const validadoEm = validadoOpt ? new Date(validadoOpt) : new Date();
  if (Number.isNaN(validadoEm.getTime())) throw new Error(`--validado-em inválido: ${validadoOpt}`);

  const html = fs.readFileSync(indexPath, 'utf8');
  const m = html.match(/^let currentSorteio = (\{.*\});$/m);
  if (!m) throw new Error('currentSorteio não encontrado no index.html (rode build-sorteio.mjs antes)');
  const sorteio = JSON.parse(m[1]);
  const pool = [...sorteio.aleatorios, ...sorteio.termino];

  // Junta as linhas de todas as listas (cada uma com o seu cabeçalho)
  const itens = [];
  for (const listaPath of listas) {
    const linhas = leLista(listaPath);
    const cab = linhas[0].map((c) => normaliza(c));
    const col = (nome) => cab.indexOf(nome);
    if (col('NOME PROJETO') === -1 || col('APLICACAO') === -1) throw new Error(`${listaPath}: precisa das colunas "Nome Projeto" e "Aplicação"`);
    for (const l of linhas.slice(1)) {
      itens.push({
        fantasia: col('NOME FANTASIA') === -1 ? '' : l[col('NOME FANTASIA')],
        projeto: l[col('NOME PROJETO')],
        aplicacao: l[col('APLICACAO')],
        gerente: col('GERENTE DE PROJETO') === -1 ? '' : l[col('GERENTE DE PROJETO')],
        scrum: col('SCRUM MASTER') === -1 ? '' : l[col('SCRUM MASTER')],
        parcela: col('PARCELA') === -1 ? '' : l[col('PARCELA')],
      });
    }
  }

  const aleatorio = [], termino = [], cancelamento = [], faltando = [], pulados = [];
  const usados = new Set();
  for (const it of itens.filter((i) => !/CANCELAMENTO/.test(normaliza(i.aplicacao)))) {
    const proj = normaliza(it.projeto);
    const apl = normaliza(it.aplicacao);
    let cands = pool.filter((r) => normaliza(r.nomeProjeto) === proj && normaliza(r.aplicacao) === apl && !usados.has(r));
    if (cands.length > 1 && it.fantasia) {
      const porFant = cands.filter((r) => normaliza(r.nomeFantasia) === normaliza(it.fantasia));
      if (porFant.length) cands = porFant;
    }
    if (!cands.length) { faltando.push(`${it.projeto} (${it.aplicacao})`); continue; }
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

  const clientesNaCampanha = new Set([...aleatorio, ...termino].map((r) => normaliza(r.nomeFantasia)));
  for (const it of itens.filter((i) => /CANCELAMENTO/.test(normaliza(i.aplicacao)))) {
    const fant = it.fantasia || it.projeto;
    if (clientesNaCampanha.has(normaliza(fant))) { pulados.push(fant); continue; }
    cancelamento.push({
      nomeFantasia: fant,
      nomeProjeto: it.projeto,
      gerente: it.gerente,
      scrumMaster: it.scrum,
      parcela: parseParcela(it.parcela),
      aplicacao: 'Cancelamento',
    });
  }

  const campanha = {
    campanha: sorteio.campanha,
    oficial: true,
    validadoEm: validadoEm.toISOString(),
    aleatorio,
    termino,
    cancelamento,
  };
  const todos = [...aleatorio, ...termino, ...cancelamento];
  const clientes = new Set(todos.map((r) => normaliza(r.nomeFantasia)));
  const brl = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const novo = substituiLinha(html, 'let currentCampanhaAtual = ', `let currentCampanhaAtual = ${JSON.stringify(campanha)};`);
  fs.writeFileSync(indexPath, novo, 'utf8');

  console.log(`Campanha Atual — ${campanha.campanha} gravada em ${indexPath}`);
  console.log(`  ${aleatorio.length} NPS Aleatório + ${termino.length} NPS Término + ${cancelamento.length} Cancelamento = ${todos.length} projetos | ${clientes.size} clientes`);
  console.log(`  Valor total: ${brl(todos.reduce((s, r) => s + (r.parcela || 0), 0))}` + (cancelamento.length ? ` (Cancelamento: ${brl(cancelamento.reduce((s, r) => s + r.parcela, 0))})` : ''));
  if (pulados.length) console.log(`  Cancelamento pulado, cliente já está na campanha: ${pulados.join(', ')}`);
  console.log(`  Validada em ${validadoEm.toLocaleString('pt-BR')}`);
}

main();

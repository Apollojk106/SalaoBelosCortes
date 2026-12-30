const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCAL = path.join(__dirname, '..', 'site', 'admin', 'conteudo.json');
const PREFIX = 'data/conteudo-';

function hasBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobSdk() {
  return require('@vercel/blob');
}

function readLocal() {
  try { return JSON.parse(fs.readFileSync(LOCAL, 'utf8')); } catch { return null; }
}

function writeLocal(data) {
  const dir = path.dirname(LOCAL);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL, JSON.stringify(data, null, 2), 'utf8');
}

async function readJson() {
  if (hasBlob()) {
    const { blobs } = await blobSdk().list({ prefix: PREFIX });
    if (blobs.length) {
      const latest = blobs.slice().sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))[0];
      const res = await fetch(latest.url, { cache: 'no-store' });
      if (res.ok) return await res.json();
    }
  }
  return readLocal();
}

async function writeJson(data) {
  const payload = { ...data, versao: Date.now() };
  if (hasBlob()) {
    const { put, list, del } = blobSdk();
    const old = await list({ prefix: PREFIX });
    await put(`${PREFIX}${payload.versao}.json`, JSON.stringify(payload), {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    if (old.blobs.length) {
      await del(old.blobs.map(b => b.url)).catch(() => {});
    }
    return payload;
  }
  if (process.env.VERCEL) {
    throw new Error('BLOB_READ_WRITE_TOKEN não configurado');
  }
  writeLocal(payload);
  return payload;
}

async function getConteudo() {
  const data = await readJson();
  if (!data) return { data: null, etag: null };
  const etag = `"${crypto.createHash('sha256').update(JSON.stringify(data)).digest('base64url').slice(0, 27)}"`;
  return { data, etag };
}

async function setConteudo(data) {
  const payload = await writeJson(data);
  const etag = `"${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('base64url').slice(0, 27)}"`;
  return { etag };
}

// Cardápio não é usado pelo Madame Pets; retorna vazio para manter a rota GET /cardapio funcional.
async function getCardapio() {
  return { data: null, etag: null };
}

async function setCardapio(data) {
  return { etag: null };
}

function invalidateCache() {}

module.exports = { getConteudo, setConteudo, getCardapio, setCardapio, invalidateCache };
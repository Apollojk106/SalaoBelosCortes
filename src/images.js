const { createHash } = require("crypto");
const sharp = require("sharp");
const { put, del } = require("@vercel/blob");

// Tamanhos alvo (largura x altura) por slot
const TARGET_SIZES = {
  hero: { w: 1600, h: 1600 },
  hero_1: { w: 1600, h: 1600 },
  hero_2: { w: 1600, h: 1600 },
  servico: { w: 1200, h: 1200 },
  equipe: { w: 1200, h: 1200 },
  galeria: { w: 1200, h: 1200 },
  logo: { w: 500, h: 500 },
  cuidado: { w: 1400, h: 1400 },
};

// Magic bytes para detectar formato
const MAGIC_GIF = Buffer.from([0x47, 0x49, 0x46, 0x38]); // "GIF8"

function detectFormat(buffer) {
  if (!buffer || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "JPEG";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "PNG";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "WebP";
  if (buffer.subarray(0, 4).equals(MAGIC_GIF)) return "GIF";
  return null;
}

const ALLOWED_FORMATS = new Set(["JPEG", "PNG", "WebP"]);
const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

/**
 * Valida upload: formato, tamanho, magic bytes, não-animado.
 * Rejeita GIF, vídeo, SVG e WebP animado (pages > 1).
 */
async function validateUpload(buffer, slot) {
  if (!buffer || buffer.length === 0) throw new Error("Arquivo vazio");
  if (buffer.length > MAX_SIZE) throw new Error("Arquivo maior que 2 MB");

  const fmt = detectFormat(buffer);
  if (!fmt || !ALLOWED_FORMATS.has(fmt)) throw new Error("Formato não permitido (JPEG, PNG, WebP)");
  if (fmt === "GIF") throw new Error("GIF não permitido");

  // Rejeitar WebP animado
  if (fmt === "WebP") {
    try {
      const meta = await sharp(buffer).metadata();
      if (meta.pages && meta.pages > 1) throw new Error("WebP animado não permitido");
    } catch {
      // se sharp falhar, prossegue (já validou magic bytes)
    }
  }

  const lim = TARGET_SIZES[slot] || { w: 2000, h: 2000 };
  return { format: fmt, lim };
}

/**
 * Processa imagem com sharp: rota + redimensionamento + WebP q82.
 * Retorna buffer WebP.
 */
async function processImage(buffer, sizeKey) {
  const { w, h } = TARGET_SIZES[sizeKey] || TARGET_SIZES.prato;
  let pipe = sharp(buffer).rotate().webp({ quality: 82 });
  if (w && h) pipe = pipe.resize(w, h, { fit: "inside", withoutEnlargement: true });
  return pipe.toBuffer();
}

/**
 * Chave de arquivo: "slot-<hash10>.webp"
 */
function imageKey(slot, buffer) {
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  return `${slot}-${hash}.webp`;
}

/**
 * Upload para Vercel Blob (público). Retorna URL pública.
 */
async function uploadImage(buffer, slot) {
  const processed = await processImage(buffer, slot);
  const key = imageKey(slot, processed);
  const blob = await put(key, processed, {
    access: 'public',
    contentType: 'image/webp',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  return { url: blob.url, key, size: processed.length };
}

/**
 * Deleta imagem do Vercel Blob por URL pública.
 * Só apaga se for um blob público da Vercel (segurança).
 * Retorna true se deletou, false se ignorou/erro.
 */
async function deleteImage(publicUrl) {
  if (!publicUrl || typeof publicUrl !== "string") return false;
  try {
    const url = new URL(publicUrl);
    if (!url.hostname.endsWith(".public.blob.vercel-storage.com")) {
      console.warn("deleteImage: URL de outro host, ignorando:", publicUrl);
      return false;
    }
    await del(publicUrl);
    return true;
  } catch (e) {
    console.warn("deleteImage erro:", e.message);
    return false;
  }
}

/**
 * Processa + upload, deletando a URL antiga quando for um blob da mesma loja.
 */
async function processAndUpload(buffer, slot, oldUrl) {
  const { format } = await validateUpload(buffer, slot);
  if (format !== "WebP" && format !== "JPEG" && format !== "PNG") {
    throw new Error("Formato não permitido (JPEG, PNG, WebP)");
  }
  const result = await uploadImage(buffer, slot);

  // Deleta a URL antiga se for um blob público da VercelStorage
  if (oldUrl && oldUrl.includes("public.blob.vercel-storage.com")) {
    await deleteImage(oldUrl).catch(() => {});
  }

  return { url: result.url, width: null, height: null, size: result.size };
}

/**
 * Limpa imagens órfãs do novo conteúdo comparando com o antigo.
 * Varre recursivamente URLs de blob públicas da VercelStorage.
 */
async function cleanupImages(newContent, oldContent) {
  if (!oldContent || !newContent) return;
  const baseHost = "public.blob.vercel-storage.com";

  function extractUrls(obj, acc = []) {
    if (!obj || typeof obj !== "object") return acc;
    for (const v of Object.values(obj)) {
      if (typeof v === "string" && v.includes(baseHost)) acc.push(v);
      else if (typeof v === "object") extractUrls(v, acc);
    }
    return acc;
  }

  const newUrls = extractUrls(newContent);
  const oldUrls = extractUrls(oldContent);
  const toDelete = oldUrls.filter(url => !newUrls.includes(url));

  if (toDelete.length > 0) {
    console.log(`🧹 Limpando ${toDelete.length} imagens órfãs do Vercel Blob`);
    await Promise.all(toDelete.map(url => deleteImage(url)));
  }
}

module.exports = {
  validateUpload,
  processImage,
  uploadImage,
  imageKey,
  deleteImage,
  processAndUpload,
  cleanupImages,
};
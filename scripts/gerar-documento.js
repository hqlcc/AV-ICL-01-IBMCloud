// Gera exemplos/documento-ficticio.png: uma "digitalização" fictícia de documento de
// identidade (só formas e cores, sem dados reais), para testar o envio ao COS.
//   node scripts/gerar-documento.js
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const L = 640, A = 400;
const px = Buffer.alloc(L * A * 3);

function ret(x, y, w, h, [r, g, b]) {
    for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) {
            const k = (j * L + i) * 3;
            px[k] = r; px[k + 1] = g; px[k + 2] = b;
        }
}

ret(0, 0, L, A, [236, 240, 233]);            // fundo do documento
ret(0, 0, L, 70, [34, 120, 80]);             // faixa superior verde
ret(24, 22, 260, 26, [220, 235, 225]);       // "título"
ret(24, 100, 170, 220, [190, 196, 205]);     // área da foto
ret(74, 140, 70, 70, [150, 158, 170]);       // "cabeça"
ret(54, 220, 110, 90, [150, 158, 170]);      // "ombros"
for (let n = 0; n < 6; n++) {                // linhas de "texto"
    ret(220, 105 + n * 36, 90, 10, [120, 130, 120]);
    ret(220, 120 + n * 36, 200 + (n % 3) * 60, 14, [60, 66, 72]);
}
ret(24, 345, 592, 30, [210, 214, 205]);      // faixa de leitura (MRZ)

// Monta o PNG (filtro 0 em cada linha).
const linhas = Buffer.alloc((L * 3 + 1) * A);
for (let y = 0; y < A; y++) px.copy(linhas, y * (L * 3 + 1) + 1, y * L * 3, (y + 1) * L * 3);

const crcTab = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTab[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function bloco(tipo, dados) {
    const t = Buffer.from(tipo), tam = Buffer.alloc(4), c = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    c.writeUInt32BE(crc(Buffer.concat([t, dados])));
    return Buffer.concat([tam, t, dados, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(L, 0); ihdr.writeUInt32BE(A, 4); ihdr[8] = 8; ihdr[9] = 2;

const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", zlib.deflateSync(linhas)),
    bloco("IEND", Buffer.alloc(0)),
]);
const destino = path.join(__dirname, "..", "exemplos", "documento-ficticio.png");
fs.writeFileSync(destino, png);
console.log("Gerado:", destino);

/*
 * GéoXlsx — écrit un vrai classeur Excel (.xlsx) sans bibliothèque externe.
 * Un .xlsx est une archive ZIP de fichiers XML : l'archive est écrite sans compression (méthode « stockée »),
 * ce qu'Excel, LibreOffice et Google Sheets lisent sans difficulté.
 *
 *   GeoXlsx.classeur([{ nom: 'Programme', colonnes: [{ titre: 'Type', largeur: 18 }, ...], lignes: [['SP', 3, 15], ...] }])
 *     → Uint8Array (contenu du fichier)
 *
 * Valeurs : nombre → cellule numérique ; Date ou texte « AAAA-MM-JJ » → date Excel (format jj/mm/aaaa) ;
 * booléen → Oui / Non ; le reste → texte. La première ligne (titres) est en gras, figée, avec filtre automatique.
 */
(function (root) {
    'use strict';

    const enc = s => new TextEncoder().encode(s);
    const xml = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
        // caractères interdits en XML 1.0
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

    // ---------- CRC-32 et archive ZIP (sans compression) ----------
    const TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
        return t;
    })();
    function crc32(b) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function zip(fichiers) {
        const parts = [], centre = [];
        let pos = 0;
        // Date DOS fixe (1er janvier 2024) : le contenu ne dépend que des données
        const heure = 0, jour = ((2024 - 1980) << 9) | (1 << 5) | 1;
        fichiers.forEach(f => {
            const nom = enc(f.nom), data = f.data, crc = crc32(data);
            const l = new DataView(new ArrayBuffer(30));
            l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(8, 0, true);
            l.setUint16(10, heure, true); l.setUint16(12, jour, true); l.setUint32(14, crc, true);
            l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, nom.length, true); l.setUint16(28, 0, true);
            parts.push(new Uint8Array(l.buffer), nom, data);
            const c = new DataView(new ArrayBuffer(46));
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
            c.setUint16(12, heure, true); c.setUint16(14, jour, true); c.setUint32(16, crc, true);
            c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nom.length, true);
            c.setUint32(42, pos, true);
            centre.push(new Uint8Array(c.buffer), nom);
            pos += 30 + nom.length + data.length;
        });
        const tailleCentre = centre.reduce((a, b) => a + b.length, 0);
        const e = new DataView(new ArrayBuffer(22));
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
        e.setUint32(12, tailleCentre, true); e.setUint32(16, pos, true);
        const tout = parts.concat(centre, [new Uint8Array(e.buffer)]);
        const out = new Uint8Array(tout.reduce((a, b) => a + b.length, 0));
        let o = 0; tout.forEach(b => { out.set(b, o); o += b.length; });
        return out;
    }

    // ---------- feuilles ----------
    const colonne = i => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
    const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
    // Numéro de série Excel d'une date (jours depuis le 30/12/1899)
    const serie = (a, m, j) => Math.round((Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000);

    function cellule(v, ref, gras) {
        const s = gras ? 1 : 0;
        if (v === null || v === undefined || v === '') return '';
        if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${gras ? ' s="1"' : ''}><v>${v}</v></c>`;
        if (v instanceof Date && !isNaN(v)) return `<c r="${ref}" s="2"><v>${serie(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate())}</v></c>`;
        if (typeof v === 'string' && ISO.test(v) && !gras) { const [, a, m, j] = v.match(ISO); return `<c r="${ref}" s="2"><v>${serie(+a, +m, +j)}</v></c>`; }
        if (typeof v === 'boolean') v = v ? 'Oui' : 'Non';
        return `<c r="${ref}" t="inlineStr"${s ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }

    function feuille(f) {
        const cols = f.colonnes || [];
        const lignes = [cols.map(c => c.titre)].concat(f.lignes || []);
        const nbCol = Math.max(1, cols.length, ...lignes.map(l => l.length));
        const derniere = colonne(nbCol - 1) + lignes.length;
        const largeurs = cols.length ? `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largeur || 14}" customWidth="1"/>`).join('')}</cols>` : '';
        const data = lignes.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => cellule(v, colonne(c) + (r + 1), r === 0)).join('')}</row>`).join('');
        return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${derniere}"/>`
            + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
            + `${largeurs}<sheetData>${data}</sheetData>${lignes.length > 1 ? `<autoFilter ref="A1:${derniere}"/>` : ''}</worksheet>`;
    }

    // Nom de feuille Excel : 31 caractères au plus, sans : \ / ? * [ ], unique dans le classeur
    function nomsFeuilles(feuilles) {
        const vus = new Set();
        return feuilles.map((f, i) => {
            let base = String(f.nom || `Feuille${i + 1}`).replace(/[:\\/?*[\]]/g, '-').replace(/^'+|'+$/g, '').slice(0, 31) || `Feuille${i + 1}`;
            let nom = base, n = 2;
            while (vus.has(nom.toLowerCase())) { const suf = ` (${n++})`; nom = base.slice(0, 31 - suf.length) + suf; }
            vus.add(nom.toLowerCase());
            return nom;
        });
    }

    function classeur(feuilles) {
        if (!Array.isArray(feuilles) || !feuilles.length) throw new Error('Classeur vide');
        const noms = nomsFeuilles(feuilles);
        const f = (nom, texte) => ({ nom, data: enc(texte) });
        const tete = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
        return zip([
            f('[Content_Types].xml', tete + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
                + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
                + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
                + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
                + feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
                + `</Types>`),
            f('_rels/.rels', tete + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
            f('xl/workbook.xml', tete + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`
                + noms.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + `</sheets>`
                + (d => d ? `<definedNames>${d}</definedNames>` : '')(feuilles.map((x, i) => (x.lignes || []).length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(noms[i].replace(/'/g, "''"))}'!$A$1:$${colonne(Math.max(1, (x.colonnes || []).length, ...(x.lignes || []).map(l => l.length)) - 1)}$${(x.lignes || []).length + 1}</definedName>` : '').join('')) + `</workbook>`),
            f('xl/_rels/workbook.xml.rels', tete + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
                + feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
                + `<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
            f('xl/styles.xml', tete + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
                + `<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>`
                + `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>`
                + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E4B7A"/><bgColor indexed="64"/></patternFill></fill></fills>`
                + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
                + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
                + `<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
                + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>`
                + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>`
                + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
            ...feuilles.map((x, i) => f(`xl/worksheets/sheet${i + 1}.xml`, feuille(x)))
        ]);
    }

    const api = { classeur, crc32, colonne, serie };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoXlsx = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

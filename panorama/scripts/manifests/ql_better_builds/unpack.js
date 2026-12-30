"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let b64Values = null;

    function base64(text) {
        if (!b64Values) {
            b64Values = new Int16Array(256);
            for (let i = 0; i < 256; i++) b64Values[i] = -1;
            for (let j = 0; j < 64; j++) b64Values[B64.charCodeAt(j)] = j;
        }
        const n = text.length;
        const out = new Uint8Array(Math.floor((n * 3) / 4) + 3);
        let o = 0;
        let bits = 0;
        let acc = 0;
        for (let k = 0; k < n; k++) {
            const v = b64Values[text.charCodeAt(k) & 255];
            if (v < 0) continue;
            acc = ((acc << 6) | v) & 0xffffff;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out[o++] = (acc >>> bits) & 255;
            }
        }
        return out.subarray(0, o);
    }

    function Tree() {
        this.table = new Uint16Array(16);
        this.trans = new Uint16Array(288);
    }
    const LBITS = new Uint8Array(30);
    const LBASE = new Uint16Array(30);
    const DBITS = new Uint8Array(30);
    const DBASE = new Uint16Array(30);
    const CLCIDX = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    const SLTREE = new Tree();
    const SDTREE = new Tree();
    (function tables() {
        let i;
        let sum;
        const bitsBase = function (bits, base, delta, first) {
            for (i = 0; i < delta; ++i) bits[i] = 0;
            for (i = 0; i < 30 - delta; ++i) bits[i + delta] = Math.floor(i / delta);
            for (sum = first, i = 0; i < 30; ++i) {
                base[i] = sum;
                sum += 1 << bits[i];
            }
        };
        bitsBase(LBITS, LBASE, 4, 3);
        bitsBase(DBITS, DBASE, 2, 1);
        LBITS[28] = 0;
        LBASE[28] = 258;
        for (i = 0; i < 7; ++i) SLTREE.table[i] = 0;
        SLTREE.table[7] = 24;
        SLTREE.table[8] = 152;
        SLTREE.table[9] = 112;
        for (i = 0; i < 24; ++i) SLTREE.trans[i] = 256 + i;
        for (i = 0; i < 144; ++i) SLTREE.trans[24 + i] = i;
        for (i = 0; i < 8; ++i) SLTREE.trans[24 + 144 + i] = 280 + i;
        for (i = 0; i < 112; ++i) SLTREE.trans[24 + 144 + 8 + i] = 144 + i;
        for (i = 0; i < 5; ++i) SDTREE.table[i] = 0;
        SDTREE.table[5] = 32;
        for (i = 0; i < 32; ++i) SDTREE.trans[i] = i;
    })();

    function buildTree(t, lengths, off, num) {
        let i;
        let sum;
        const offs = new Uint16Array(16);
        for (i = 0; i < 16; ++i) t.table[i] = 0;
        for (i = 0; i < num; ++i) t.table[lengths[off + i]]++;
        t.table[0] = 0;
        for (sum = 0, i = 0; i < 16; ++i) {
            offs[i] = sum;
            sum += t.table[i];
        }
        for (i = 0; i < num; ++i) if (lengths[off + i]) t.trans[offs[lengths[off + i]]++] = i;
    }
    const MAX_TEXT = 4000000;
    const MAX_OUT = 16000000;
    function State(src) {
        this.src = src;
        this.i = 0;
        this.tag = 0;
        this.bitcount = 0;
        this.out = new Uint8Array(Math.max(4096, src.length * 4));
        this.o = 0;
        this.ltree = new Tree();
        this.dtree = new Tree();
    }
    function room(d, extra) {
        if (d.o + extra > MAX_OUT) throw new Error("inflate: more than " + MAX_OUT + " bytes");
        if (d.o + extra <= d.out.length) return;
        const bigger = new Uint8Array(Math.max(d.out.length * 2, d.o + extra + 4096));
        bigger.set(d.out.subarray(0, d.o));
        d.out = bigger;
    }
    function getBit(d) {
        if (!d.bitcount--) {
            d.tag = d.src[d.i++];
            d.bitcount = 7;
        }
        const bit = d.tag & 1;
        d.tag >>>= 1;
        return bit;
    }
    function readBits(d, num, base) {
        if (!num) return base;
        while (d.bitcount < 24) {
            d.tag |= d.src[d.i++] << d.bitcount;
            d.bitcount += 8;
        }
        const val = d.tag & (0xffff >>> (16 - num));
        d.tag >>>= num;
        d.bitcount -= num;
        return val + base;
    }
    function decodeSymbol(d, t) {
        while (d.bitcount < 24) {
            d.tag |= d.src[d.i++] << d.bitcount;
            d.bitcount += 8;
        }
        let sum = 0;
        let cur = 0;
        let len = 0;
        let tag = d.tag;
        do {
            cur = 2 * cur + (tag & 1);
            tag >>>= 1;
            ++len;
            sum += t.table[len];
            cur -= t.table[len];
        } while (cur >= 0);
        d.tag = tag;
        d.bitcount -= len;
        return t.trans[sum + cur];
    }
    function decodeTrees(d, lt, dt) {
        let prev;
        const hlit = readBits(d, 5, 257);
        const hdist = readBits(d, 5, 1);
        const hclen = readBits(d, 4, 4);
        let i;
        let num;
        let length;
        const lengths = new Uint8Array(320);
        const codeTree = new Tree();
        for (i = 0; i < 19; ++i) lengths[i] = 0;
        for (i = 0; i < hclen; ++i) lengths[CLCIDX[i]] = readBits(d, 3, 0);
        buildTree(codeTree, lengths, 0, 19);
        for (num = 0; num < hlit + hdist; ) {
            const sym = decodeSymbol(d, codeTree);
            switch (sym) {
                case 16:
                    prev = lengths[num - 1];
                    for (length = readBits(d, 2, 3); length; --length) lengths[num++] = prev;
                    break;
                case 17:
                    for (length = readBits(d, 3, 3); length; --length) lengths[num++] = 0;
                    break;
                case 18:
                    for (length = readBits(d, 7, 11); length; --length) lengths[num++] = 0;
                    break;
                default:
                    lengths[num++] = sym;
                    break;
            }
        }
        buildTree(lt, lengths, 0, hlit);
        buildTree(dt, lengths, hlit, hdist);
    }
    function inflateBlockData(d, lt, dt) {
        for (;;) {
            let sym = decodeSymbol(d, lt);
            if (sym === 256) return;
            if (sym < 256) {
                room(d, 1);
                d.out[d.o++] = sym;
                continue;
            }
            sym -= 257;
            const length = readBits(d, LBITS[sym], LBASE[sym]);
            const dist = decodeSymbol(d, dt);
            const offs = d.o - readBits(d, DBITS[dist], DBASE[dist]);
            if (offs < 0) throw new Error("inflate: a copy from before the start");
            room(d, length);
            for (let i = offs; i < offs + length; ++i) d.out[d.o++] = d.out[i];
        }
    }
    function inflateUncompressedBlock(d) {
        while (d.bitcount > 8) {
            d.i--;
            d.bitcount -= 8;
        }
        let length = d.src[d.i + 1];
        length = 256 * length + d.src[d.i];
        let invlength = d.src[d.i + 3];
        invlength = 256 * invlength + d.src[d.i + 2];
        if (length !== (~invlength & 0x0000ffff)) throw new Error("inflate: a stored block's length does not check");
        d.i += 4;
        room(d, length);
        for (let i = length; i; --i) d.out[d.o++] = d.src[d.i++];
        d.bitcount = 0;
    }
    function inflate(src) {
        const d = new State(src);
        let bfinal;
        let btype;
        do {
            bfinal = getBit(d);
            btype = readBits(d, 2, 0);
            if (btype === 0) inflateUncompressedBlock(d);
            else if (btype === 1) inflateBlockData(d, SLTREE, SDTREE);
            else if (btype === 2) {
                decodeTrees(d, d.ltree, d.dtree);
                inflateBlockData(d, d.ltree, d.dtree);
            } else throw new Error("inflate: block type " + btype);
        } while (!bfinal);
        return d.out.subarray(0, d.o);
    }

    function utf8(bytes) {
        let b;
        let c;
        const n = bytes.length;
        let codes = [];
        const parts = [];
        let i = 0;
        while (i < n) {
            b = bytes[i++];
            if (b < 0x80) c = b;
            else if (b >= 0xc0 && b < 0xe0 && i < n) c = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
            else if (b >= 0xe0 && b < 0xf0 && i + 1 < n) {
                c = ((b & 0x0f) << 12) | ((bytes[i] & 0x3f) << 6) | (bytes[i + 1] & 0x3f);
                i += 2;
            } else if (b >= 0xf0 && i + 2 < n) {
                c = ((b & 0x07) << 18) | ((bytes[i] & 0x3f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
                i += 3;
            } else c = 0xfffd;
            if (c > 0xffff) {
                c -= 0x10000;
                codes.push(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff));
            } else codes.push(c);
            if (codes.length >= 8192) {
                parts.push(String.fromCharCode.apply(null, codes));
                codes = [];
            }
        }
        if (codes.length) parts.push(String.fromCharCode.apply(null, codes));
        return parts.join("");
    }

    function decode(text) {
        if (text.length > MAX_TEXT) throw new Error("the text is too long (" + text.length + " characters)");
        return utf8(inflate(base64(text)));
    }

    feature.BUILD_GEM_UNPACK = { base64, inflate, utf8, decode };
})();

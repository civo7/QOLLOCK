"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const fzstd = (function () {
        /* fzstd 0.1.1 lib/index.js
         * MIT License
         *
         * Copyright (c) 2020 Arjun Barrett
         *
         * Permission is hereby granted, free of charge, to any person obtaining a copy
         * of this software and associated documentation files (the "Software"), to deal
         * in the Software without restriction, including without limitation the rights
         * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
         * copies of the Software, and to permit persons to whom the Software is
         * furnished to do so, subject to the following conditions:
         *
         * The above copyright notice and this permission notice shall be included in all
         * copies or substantial portions of the Software.
         *
         * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
         * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
         * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
         * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
         * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
         * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
         * SOFTWARE.
         */
        const ab = ArrayBuffer;
        const u8 = Uint8Array;
        const u16 = Uint16Array;
        const i16 = Int16Array;
        const i32 = Int32Array;
        const slc = function (v, s, e) {
            if (u8.prototype.slice) return u8.prototype.slice.call(v, s, e);
            if (s == null || s < 0) s = 0;
            if (e == null || e > v.length) e = v.length;
            const n = new u8(e - s);
            n.set(v.subarray(s, e));
            return n;
        };
        const fill = function (v, n, s, e) {
            if (u8.prototype.fill) return u8.prototype.fill.call(v, n, s, e);
            if (s == null || s < 0) s = 0;
            if (e == null || e > v.length) e = v.length;
            for (; s < e; ++s) v[s] = n;
            return v;
        };
        const cpw = function (v, t, s, e) {
            if (u8.prototype.copyWithin) return u8.prototype.copyWithin.call(v, t, s, e);
            if (s == null || s < 0) s = 0;
            if (e == null || e > v.length) e = v.length;
            while (s < e) {
                v[t++] = v[s++];
            }
        };
        const ec = [
            "invalid zstd data",
            "window size too large (>2046MB)",
            "invalid block type",
            "FSE accuracy too high",
            "match distance too far back",
            "unexpected EOF"
        ];
        const err = function (ind, msg, nt) {
            const e = new Error(msg || ec[ind]);
            e.code = ind;
            if (Error.captureStackTrace) Error.captureStackTrace(e, err);
            if (!nt) throw e;
            return e;
        };
        const rb = function (d, b, n) {
            let i = 0;
            let o = 0;
            for (; i < n; ++i) o |= d[b++] << (i << 3);
            return o;
        };
        const b4 = function (d, b) {
            return (d[b] | (d[b + 1] << 8) | (d[b + 2] << 16) | (d[b + 3] << 24)) >>> 0;
        };
        const rzfh = function (dat, w) {
            const n3 = dat[0] | (dat[1] << 8) | (dat[2] << 16);
            if (n3 == 0x2fb528 && dat[3] == 253) {
                const flg = dat[4];
                const ss = (flg >> 5) & 1;
                const cc = (flg >> 2) & 1;
                const df = flg & 3;
                const fcf = flg >> 6;
                if (flg & 8) err(0);
                let bt = 6 - ss;
                const db = df == 3 ? 4 : df;
                const di = rb(dat, bt, db);
                bt += db;
                const fsb = fcf ? 1 << fcf : ss;
                const fss = rb(dat, bt, fsb) + (fcf == 1 && 256);
                let ws = fss;
                if (!ss) {
                    const wb = 1 << (10 + (dat[5] >> 3));
                    ws = wb + (wb >> 3) * (dat[5] & 7);
                }
                if (ws > 2145386496) err(1);
                const buf = new u8((w == 1 ? fss || ws : w ? 0 : ws) + 12);
                ((buf[0] = 1), (buf[4] = 4), (buf[8] = 8));
                return {
                    b: bt + fsb,
                    y: 0,
                    l: 0,
                    d: di,
                    w: w && w != 1 ? w : buf.subarray(12),
                    e: ws,
                    o: new i32(buf.buffer, 0, 3),
                    u: fss,
                    c: cc,
                    m: Math.min(131072, ws)
                };
            } else if (((n3 >> 4) | (dat[3] << 20)) == 0x184d2a5) {
                return b4(dat, 4) + 8;
            }
            err(0);
        };
        const msb = function (val) {
            let bits = 0;
            for (; 1 << bits <= val; ++bits);
            return bits - 1;
        };
        const rfse = function (dat, bt, mal) {
            let tpos = (bt << 3) + 4;
            const al = (dat[bt] & 15) + 5;
            if (al > mal) err(3);
            const sz = 1 << al;
            let probs = sz;
            let sym = -1;
            let re = -1;
            let i = -1;
            let ht = sz;
            const buf = new ab(512 + (sz << 2));
            const freq = new i16(buf, 0, 256);
            const dstate = new u16(buf, 0, 256);
            const nstate = new u16(buf, 512, sz);
            const bb1 = 512 + (sz << 1);
            const syms = new u8(buf, bb1, sz);
            const nbits = new u8(buf, bb1 + sz);
            while (sym < 255 && probs > 0) {
                const bits = msb(probs + 1);
                const cbt = tpos >> 3;
                const msk = (1 << (bits + 1)) - 1;
                let val = ((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (tpos & 7)) & msk;
                const msk1fb = (1 << bits) - 1;
                const msv = msk - probs - 1;
                const sval = val & msk1fb;
                if (sval < msv) ((tpos += bits), (val = sval));
                else {
                    tpos += bits + 1;
                    if (val > msk1fb) val -= msv;
                }
                freq[++sym] = --val;
                if (val == -1) {
                    probs += val;
                    syms[--ht] = sym;
                } else probs -= val;
                if (!val) {
                    do {
                        const rbt = tpos >> 3;
                        re = ((dat[rbt] | (dat[rbt + 1] << 8)) >> (tpos & 7)) & 3;
                        tpos += 2;
                        sym += re;
                    } while (re == 3);
                }
            }
            if (sym > 255 || probs) err(0);
            let sympos = 0;
            const sstep = (sz >> 1) + (sz >> 3) + 3;
            const smask = sz - 1;
            for (let s = 0; s <= sym; ++s) {
                const sf = freq[s];
                if (sf < 1) {
                    dstate[s] = -sf;
                    continue;
                }
                for (i = 0; i < sf; ++i) {
                    syms[sympos] = s;
                    do {
                        sympos = (sympos + sstep) & smask;
                    } while (sympos >= ht);
                }
            }
            if (sympos) err(0);
            for (i = 0; i < sz; ++i) {
                const ns = dstate[syms[i]]++;
                const nb = (nbits[i] = al - msb(ns));
                nstate[i] = (ns << nb) - sz;
            }
            return [
                (tpos + 7) >> 3,
                {
                    b: al,
                    s: syms,
                    n: nbits,
                    t: nstate
                }
            ];
        };
        const rhu = function (dat, bt) {
            let wt;
            let i = 0;
            let wc = -1;
            const buf = new u8(292);
            const hb = dat[bt];
            const hw = buf.subarray(0, 256);
            const rc = buf.subarray(256, 268);
            const ri = new u16(buf.buffer, 268);
            if (hb < 128) {
                const _a = rfse(dat, bt + 1, 6);
                const ebt = _a[0];
                const fdt = _a[1];
                bt += hb;
                const epos = ebt << 3;
                const lb = dat[bt];
                if (!lb) err(0);
                let st1 = 0;
                let st2 = 0;
                let btr1 = fdt.b;
                let btr2 = btr1;
                let fpos = (++bt << 3) - 8 + msb(lb);
                for (;;) {
                    fpos -= btr1;
                    if (fpos < epos) break;
                    let cbt = fpos >> 3;
                    st1 += ((dat[cbt] | (dat[cbt + 1] << 8)) >> (fpos & 7)) & ((1 << btr1) - 1);
                    hw[++wc] = fdt.s[st1];
                    fpos -= btr2;
                    if (fpos < epos) break;
                    cbt = fpos >> 3;
                    st2 += ((dat[cbt] | (dat[cbt + 1] << 8)) >> (fpos & 7)) & ((1 << btr2) - 1);
                    hw[++wc] = fdt.s[st2];
                    btr1 = fdt.n[st1];
                    st1 = fdt.t[st1];
                    btr2 = fdt.n[st2];
                    st2 = fdt.t[st2];
                }
                if (++wc > 255) err(0);
            } else {
                wc = hb - 127;
                for (; i < wc; i += 2) {
                    const byte = dat[++bt];
                    hw[i] = byte >> 4;
                    hw[i + 1] = byte & 15;
                }
                ++bt;
            }
            let wes = 0;
            for (i = 0; i < wc; ++i) {
                wt = hw[i];
                if (wt > 11) err(0);
                wes += wt && 1 << (wt - 1);
            }
            const mb = msb(wes) + 1;
            const ts = 1 << mb;
            const rem = ts - wes;
            if (rem & (rem - 1)) err(0);
            hw[wc++] = msb(rem) + 1;
            for (i = 0; i < wc; ++i) {
                wt = hw[i];
                ++rc[(hw[i] = wt && mb + 1 - wt)];
            }
            const hbuf = new u8(ts << 1);
            const syms = hbuf.subarray(0, ts);
            const nb = hbuf.subarray(ts);
            ri[mb] = 0;
            for (i = mb; i > 0; --i) {
                const pv = ri[i];
                fill(nb, i, pv, (ri[i - 1] = pv + rc[i] * (1 << (mb - i))));
            }
            if (ri[0] != ts) err(0);
            for (i = 0; i < wc; ++i) {
                const bits = hw[i];
                if (bits) {
                    const code = ri[bits];
                    fill(syms, i, code, (ri[bits] = code + (1 << (mb - bits))));
                }
            }
            return [
                bt,
                {
                    n: nb,
                    b: mb,
                    s: syms
                }
            ];
        };
        const dllt = rfse(new u8([81, 16, 99, 140, 49, 198, 24, 99, 12, 33, 196, 24, 99, 102, 102, 134, 70, 146, 4]), 0, 6)[1];
        const dmlt = rfse(
            new u8([33, 20, 196, 24, 99, 140, 33, 132, 16, 66, 8, 33, 132, 16, 66, 8, 33, 68, 68, 68, 68, 68, 68, 68, 68, 36, 9]),
            0,
            6
        )[1];
        const doct = rfse(new u8([32, 132, 16, 66, 102, 70, 68, 68, 68, 68, 36, 73, 2]), 0, 5)[1];
        const b2bl = function (b, s) {
            const len = b.length;
            const bl = new i32(len);
            for (let i = 0; i < len; ++i) {
                bl[i] = s;
                s += 1 << b[i];
            }
            return bl;
        };
        const llb = new u8(new i32([0, 0, 0, 0, 16843009, 50528770, 134678020, 202050057, 269422093]).buffer, 0, 36);
        const llbl = b2bl(llb, 0);
        const mlb = new u8(new i32([0, 0, 0, 0, 0, 0, 0, 0, 16843009, 50528770, 117769220, 185207048, 252579084, 16]).buffer, 0, 53);
        const mlbl = b2bl(mlb, 3);
        const dhu = function (dat, out, hu) {
            const len = dat.length;
            const ss = out.length;
            const lb = dat[len - 1];
            const msk = (1 << hu.b) - 1;
            const eb = -hu.b;
            if (!lb) err(0);
            let st = 0;
            let btr = hu.b;
            let pos = (len << 3) - 8 + msb(lb) - btr;
            let i = -1;
            for (; pos > eb && i < ss; ) {
                const cbt = pos >> 3;
                const val = (dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (pos & 7);
                st = ((st << btr) | val) & msk;
                out[++i] = hu.s[st];
                pos -= btr = hu.n[st];
            }
            if (pos != eb || i + 1 != ss) err(0);
        };
        const dhu4 = function (dat, out, hu) {
            let bt = 6;
            const ss = out.length;
            const sz1 = (ss + 3) >> 2;
            const sz2 = sz1 << 1;
            const sz3 = sz1 + sz2;
            dhu(dat.subarray(bt, (bt += dat[0] | (dat[1] << 8))), out.subarray(0, sz1), hu);
            dhu(dat.subarray(bt, (bt += dat[2] | (dat[3] << 8))), out.subarray(sz1, sz2), hu);
            dhu(dat.subarray(bt, (bt += dat[4] | (dat[5] << 8))), out.subarray(sz2, sz3), hu);
            dhu(dat.subarray(bt), out.subarray(sz3), hu);
        };
        const rzb = function (dat, st, out) {
            let i;
            let _a;
            let bt = st.b;
            const b0 = dat[bt];
            const btype = (b0 >> 1) & 3;
            st.l = b0 & 1;
            const sz = (b0 >> 3) | (dat[bt + 1] << 5) | (dat[bt + 2] << 13);
            const ebt = (bt += 3) + sz;
            if (btype == 1) {
                if (bt >= dat.length) return;
                st.b = bt + 1;
                if (out) {
                    fill(out, dat[bt], st.y, (st.y += sz));
                    return out;
                }
                return fill(new u8(sz), dat[bt]);
            }
            if (ebt > dat.length) return;
            if (btype == 0) {
                st.b = ebt;
                if (out) {
                    out.set(dat.subarray(bt, ebt), st.y);
                    st.y += sz;
                    return out;
                }
                return slc(dat, bt, ebt);
            }
            if (btype == 2) {
                const b3 = dat[bt];
                const lbt = b3 & 3;
                const sf = (b3 >> 2) & 3;
                let lss = b3 >> 4;
                let lcs = 0;
                let s4 = 0;
                if (lbt < 2) {
                    if (sf & 1) lss |= (dat[++bt] << 4) | (sf & 2 && dat[++bt] << 12);
                    else lss = b3 >> 3;
                } else {
                    s4 = sf;
                    if (sf < 2) ((lss |= (dat[++bt] & 63) << 4), (lcs = (dat[bt] >> 6) | (dat[++bt] << 2)));
                    else if (sf == 2) ((lss |= (dat[++bt] << 4) | ((dat[++bt] & 3) << 12)), (lcs = (dat[bt] >> 2) | (dat[++bt] << 6)));
                    else
                        ((lss |= (dat[++bt] << 4) | ((dat[++bt] & 63) << 12)),
                            (lcs = (dat[bt] >> 6) | (dat[++bt] << 2) | (dat[++bt] << 10)));
                }
                ++bt;
                let buf = out ? out.subarray(st.y, st.y + st.m) : new u8(st.m);
                let spl = buf.length - lss;
                if (lbt == 0) buf.set(dat.subarray(bt, (bt += lss)), spl);
                else if (lbt == 1) fill(buf, dat[bt++], spl);
                else {
                    let hu = st.h;
                    if (lbt == 2) {
                        const hud = rhu(dat, bt);
                        lcs += bt - (bt = hud[0]);
                        st.h = hu = hud[1];
                    } else if (!hu) err(0);
                    (s4 ? dhu4 : dhu)(dat.subarray(bt, (bt += lcs)), buf.subarray(spl), hu);
                }
                let ns = dat[bt++];
                if (ns) {
                    if (ns == 255) ns = (dat[bt++] | (dat[bt++] << 8)) + 0x7f00;
                    else if (ns > 127) ns = ((ns - 128) << 8) | dat[bt++];
                    const scm = dat[bt++];
                    if (scm & 3) err(0);
                    const dts = [dmlt, doct, dllt];
                    for (i = 2; i > -1; --i) {
                        const md = (scm >> ((i << 1) + 2)) & 3;
                        if (md == 1) {
                            const rbuf = new u8([0, 0, dat[bt++]]);
                            dts[i] = {
                                s: rbuf.subarray(2, 3),
                                n: rbuf.subarray(0, 1),
                                t: new u16(rbuf.buffer, 0, 1),
                                b: 0
                            };
                        } else if (md == 2) {
                            ((_a = rfse(dat, bt, 9 - (i & 1))), (bt = _a[0]), (dts[i] = _a[1]));
                        } else if (md == 3) {
                            if (!st.t) err(0);
                            dts[i] = st.t[i];
                        }
                    }
                    const _b = (st.t = dts);
                    const mlt = _b[0];
                    const oct = _b[1];
                    const llt = _b[2];
                    const lb = dat[ebt - 1];
                    if (!lb) err(0);
                    let spos = (ebt << 3) - 8 + msb(lb) - llt.b;
                    let cbt = spos >> 3;
                    let oubt = 0;
                    let lst = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << llt.b) - 1);
                    cbt = (spos -= oct.b) >> 3;
                    let ost = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << oct.b) - 1);
                    cbt = (spos -= mlt.b) >> 3;
                    let mst = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << mlt.b) - 1);
                    for (++ns; --ns; ) {
                        const llc = llt.s[lst];
                        const lbtr = llt.n[lst];
                        const mlc = mlt.s[mst];
                        const mbtr = mlt.n[mst];
                        const ofc = oct.s[ost];
                        const obtr = oct.n[ost];
                        cbt = (spos -= ofc) >> 3;
                        const ofp = 1 << ofc;
                        let off =
                            ofp +
                            (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16) | (dat[cbt + 3] << 24)) >>> (spos & 7)) & (ofp - 1));
                        cbt = (spos -= mlb[mlc]) >> 3;
                        let ml =
                            mlbl[mlc] + (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (spos & 7)) & ((1 << mlb[mlc]) - 1));
                        cbt = (spos -= llb[llc]) >> 3;
                        const ll =
                            llbl[llc] + (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (spos & 7)) & ((1 << llb[llc]) - 1));
                        cbt = (spos -= lbtr) >> 3;
                        lst = llt.t[lst] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << lbtr) - 1));
                        cbt = (spos -= mbtr) >> 3;
                        mst = mlt.t[mst] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << mbtr) - 1));
                        cbt = (spos -= obtr) >> 3;
                        ost = oct.t[ost] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << obtr) - 1));
                        if (off > 3) {
                            st.o[2] = st.o[1];
                            st.o[1] = st.o[0];
                            st.o[0] = off -= 3;
                        } else {
                            const idx = off - (ll != 0);
                            if (idx) {
                                off = idx == 3 ? st.o[0] - 1 : st.o[idx];
                                if (idx > 1) st.o[2] = st.o[1];
                                st.o[1] = st.o[0];
                                st.o[0] = off;
                            } else off = st.o[0];
                        }
                        for (i = 0; i < ll; ++i) {
                            buf[oubt + i] = buf[spl + i];
                        }
                        ((oubt += ll), (spl += ll));
                        let stin = oubt - off;
                        if (stin < 0) {
                            let len = -stin;
                            const bs = st.e + stin;
                            if (len > ml) len = ml;
                            for (i = 0; i < len; ++i) {
                                buf[oubt + i] = st.w[bs + i];
                            }
                            ((oubt += len), (ml -= len), (stin = 0));
                        }
                        for (i = 0; i < ml; ++i) {
                            buf[oubt + i] = buf[stin + i];
                        }
                        oubt += ml;
                    }
                    if (oubt != spl) {
                        while (spl < buf.length) {
                            buf[oubt++] = buf[spl++];
                        }
                    } else oubt = buf.length;
                    if (out) st.y += oubt;
                    else buf = slc(buf, 0, oubt);
                } else if (out) {
                    st.y += lss;
                    if (spl) {
                        for (i = 0; i < lss; ++i) {
                            buf[i] = buf[spl + i];
                        }
                    }
                } else if (spl) buf = slc(buf, spl);
                st.b = ebt;
                return buf;
            }
            err(2);
        };
        const cct = function (bufs, ol) {
            if (bufs.length == 1) return bufs[0];
            const buf = new u8(ol);
            for (let i = 0, b = 0; i < bufs.length; ++i) {
                const chk = bufs[i];
                buf.set(chk, b);
                b += chk.length;
            }
            return buf;
        };
        function decompress(dat, buf) {
            const bufs = [];
            const nb = +!buf;
            let bt = 0;
            let ol = 0;
            for (; dat.length; ) {
                const st = rzfh(dat, nb || buf);
                if (typeof st == "object") {
                    if (nb) {
                        buf = null;
                        if (st.w.length == st.u) {
                            bufs.push((buf = st.w));
                            ol += st.u;
                        }
                    } else {
                        bufs.push(buf);
                        st.e = 0;
                    }
                    for (; !st.l; ) {
                        const blk = rzb(dat, st, buf);
                        if (!blk) err(5);
                        if (buf) st.e = st.y;
                        else {
                            bufs.push(blk);
                            ol += blk.length;
                            cpw(st.w, 0, blk.length);
                            st.w.set(blk, st.w.length - blk.length);
                        }
                    }
                    bt = st.b + st.c * 4;
                } else bt = st;
                dat = dat.subarray(bt);
            }
            return cct(bufs, ol);
        }
        return { decompress };
    })();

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

    function fields(bytes, start, end, each) {
        let p = start;
        function varint() {
            let lo = 0;
            let shift = 0;
            let b;
            do {
                if (p >= end || shift > 63) throw new Error("bad varint");
                b = bytes[p++];
                if (shift < 32) lo |= (b & 0x7f) << shift;
                shift += 7;
            } while (b & 0x80);
            return lo >>> 0;
        }
        function bigVarint() {
            const at = p;
            const v = varint();
            if (p - at > 5) throw new Error("bad length");
            return v;
        }
        while (p < end) {
            const k = bigVarint();
            const field = Math.floor(k / 8);
            const wire = k & 7;
            if (field < 1) throw new Error("bad field");
            if (wire === 0) each(field, 0, varint(), 0, 0);
            else if (wire === 2) {
                const len = bigVarint();
                if (p + len > end) throw new Error("bad length");
                each(field, 2, 0, p, p + len);
                p += len;
            } else if (wire === 5) {
                if (p + 4 > end) throw new Error("short fixed32");
                each(field, 5, (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0, 0, 0);
                p += 4;
            } else if (wire === 1) {
                if (p + 8 > end) throw new Error("short fixed64");
                p += 8;
            } else throw new Error("bad wire type " + wire);
        }
    }

    function mod(bytes, from, to) {
        const m = { abilityId: 0, note: "", sell: 0, imbue: 0 };
        fields(bytes, from, to, (f, w, v, a, b) => {
            if (f === 1 && w === 0) m.abilityId = v;
            else if (f === 2 && w === 2) m.note = utf8(bytes.subarray(a, b));
            else if (f === 4 && w === 0) m.sell = v;
            else if (f === 5 && w === 0) m.imbue = v;
        });
        return m;
    }

    function category(bytes, from, to) {
        const c = { name: "", mods: [] };
        fields(bytes, from, to, (f, w, v, a, b) => {
            if (f === 1 && w === 2) c.mods.push(mod(bytes, a, b));
            else if (f === 2 && w === 2) c.name = utf8(bytes.subarray(a, b));
        });
        return c;
    }

    function decode(text) {
        try {
            if (typeof text !== "string" || !text) return null;
            const packed = base64(text);
            if (packed.length < 8 || packed[0] !== 0x28 || packed[1] !== 0xb5 || packed[2] !== 0x2f || packed[3] !== 0xfd) return null;
            const bytes = fzstd.decompress(packed);
            const build = { id: 0, hero: 0, author: 0, updated: 0, version: 0, categories: [] };
            fields(bytes, 0, bytes.length, (f, w, v, a, b) => {
                if (w === 0 && f === 1) build.id = v;
                else if (w === 0 && f === 2) build.hero = v;
                else if (w === 0 && f === 3) build.author = v;
                else if (w === 0 && f === 4) build.updated = v;
                else if (w === 0 && f === 8) build.version = v;
                else if (w === 2 && f === 10) {
                    fields(bytes, a, b, (df, dw, dv, da, db) => {
                        if (df === 1 && dw === 2) build.categories.push(category(bytes, da, db));
                    });
                }
            });
            return build.id ? build : null;
        } catch (e) {
            return null;
        }
    }

    const BUILD_GEM_ANNOTATIONS = { decode };
    const BUILD_GEM_ICONS = {
        10116178: "s2r://panorama/images/hud/abilities/spectre/blood_bomb_psd.vtex",
        11154161: "s2r://panorama/images/hud/abilities/priest/priest_trap_psd.vtex",
        11664367: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        12456023: "s2r://panorama/images/hud/abilities/magician/magician_cloneturret_psd.vtex",
        15584241: "s2r://panorama/images/hud/abilities/ability_activate_psd.vtex",
        17949280: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        18921423: "s2r://panorama/images/hud/abilities/kelvin/freezing_grenade_psd.vtex",
        21628267: "s2r://panorama/images/hud/abilities/kali/kali_whirling_blade_psd.vtex",
        37090126: "s2r://panorama/images/hud/abilities/chess/chessmaster_undobishop_psd.vtex",
        58655583: "s2r://panorama/images/hud/abilities/chrono/chrono_time_bomb_psd.vtex",
        100068731: "s2r://panorama/images/hud/abilities/wrecker/wrecking_crew_psd.vtex",
        103496908: "s2r://panorama/images/hud/abilities/doorman/doorman_bell_psd.vtex",
        109766091: "s2r://panorama/images/hud/abilities/doorman/doorman_doorway_psd.vtex",
        147493976: "s2r://panorama/images/hud/abilities/fencer/fencer_lungingstab_psd.vtex",
        152191637: "s2r://panorama/images/hud/abilities/tokamak/tokamak_hot_shot_psd.vtex",
        191022746: "s2r://panorama/images/hud/abilities/magician/magician_copyult_psd.vtex",
        193508101: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_rake_psd.vtex",
        201562678: "s2r://panorama/images/hud/abilities/lash/lash_flog_psd.vtex",
        208809857: "s2r://panorama/images/hud/abilities/wrecker/salvage_psd.vtex",
        218284420: "s2r://panorama/images/hud/abilities/spectre/life_drain_psd.vtex",
        249410288: "s2r://panorama/images/hud/abilities/sumo/sumo_vacuum_psd.vtex",
        267712790: "s2r://panorama/images/hud/abilities/nurse/leech_psd.vtex",
        289749826: "s2r://panorama/images/hud/abilities/tokamak/tokamak_hot_shot_psd.vtex",
        299875845: "s2r://panorama/images/hud/abilities/baba/pigeon_launcher_psd.vtex",
        309803113: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        318567870: "s2r://panorama/images/hud/abilities/engineer_fissure_2_activate_psd.vtex",
        337723920: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        348689004: "s2r://panorama/images/hud/abilities/thumper/thumper_ability_1_psd.vtex",
        356935139: "s2r://panorama/images/hud/abilities/ratking/ratking_swarm_psd.vtex",
        363299194: "s2r://panorama/images/hud/abilities/rutger/rutger_pulse_psd.vtex",
        370209602: "s2r://panorama/images/hud/abilities/synth/synth_grasp_psd.vtex",
        371372145: "s2r://panorama/images/hud/abilities/inferno_deflect_psd.vtex",
        374042410: "s2r://panorama/images/hud/abilities/deadpack/deadpack_thermalmass_psd.vtex",
        384715776: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        397010810: "s2r://panorama/images/hud/abilities/lash/lash_counter_lash_psd.vtex",
        406697186: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        421275722: "s2r://panorama/images/hud/abilities/cadence/cadence_ability_2_psd.vtex",
        425769687: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        436205884: "s2r://panorama/images/hud/abilities/artist/artist_brushflick_psd.vtex",
        463497510: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        476551004: "s2r://panorama/images/hud/abilities/warden/warden_crowd_control_psd.vtex",
        488392205: "s2r://panorama/images/hud/abilities/bebop/bebop_sticky_bomb_psd.vtex",
        491391007: "s2r://panorama/images/hud/abilities/inferno_molotov_psd.vtex",
        492030745: "s2r://panorama/images/hud/abilities/sumo/sumo_pork_bun_psd.vtex",
        494112189: "s2r://panorama/images/hud/abilities/fencer/fencer_ult_psd.vtex",
        509856396: "s2r://panorama/images/hud/abilities/bull_jump_psd.vtex",
        511336372: "s2r://panorama/images/hud/abilities/engineer_fissure_2_activate_psd.vtex",
        511524160: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        512733154: "s2r://panorama/images/hud/abilities/archer/imobolize_trap_psd.vtex",
        515791019: "s2r://panorama/images/hud/abilities/werewolf/werewolf_lycancurse_psd.vtex",
        519124136: "s2r://panorama/images/hud/abilities/lash/lash_flog_psd.vtex",
        519260576: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        536278136: "s2r://panorama/images/hud/abilities/familiar/familiar_helpers_psd.vtex",
        537527508: "s2r://panorama/images/hud/abilities/hornet/vindicta_stake_psd.vtex",
        539192269: "s2r://panorama/images/hud/abilities/giga_chain_psd.vtex",
        548943648: "s2r://panorama/images/hud/abilities/archer/archer_charged_shot_psd.vtex",
        599532073: "s2r://panorama/images/hud/abilities/cadence/cadence_ability_4_psd.vtex",
        604448162: "s2r://panorama/images/hud/abilities/bookworm/bookworm_dragon_psd.vtex",
        620778714: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        629925354: "s2r://panorama/images/hud/abilities/necro/necro_siphon_psd.vtex",
        639385332: "s2r://panorama/images/hud/abilities/rutger/rutger_force_field_psd.vtex",
        645773760: "s2r://panorama/images/hud/abilities/viper/viper_debuffdagger_psd.vtex",
        653642027: "s2r://panorama/images/hud/abilities/ability_activate_psd.vtex",
        677666973: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        682591488: "s2r://panorama/images/hud/abilities/bull_jump_psd.vtex",
        683490631: "s2r://panorama/images/hud/abilities/nurse/needle_psd.vtex",
        690412829: "s2r://panorama/images/hud/abilities/ratking/ratking_shield_psd.vtex",
        715325746: "s2r://panorama/images/hud/abilities/spectre/blood_bomb_psd.vtex",
        715762406: "s2r://panorama/images/hud/abilities/bull_beef_psd.vtex",
        725153709: "s2r://panorama/images/hud/abilities/fencer/fencer_sigil_psd.vtex",
        731943444: "s2r://panorama/images/hud/abilities/haze/haze_bullet_flurry_psd.vtex",
        750371308: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        755723302: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        755819616: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        759370291: "s2r://panorama/images/hud/abilities/mirage/mirage_djinns_reach_psd.vtex",
        760825750: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_nox_nostra_psd.vtex",
        775377419: "s2r://panorama/images/hud/abilities/hornet/hornet_assassinate_psd.vtex",
        808611817: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        809682515: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        836615329: "s2r://panorama/images/hud/abilities/artist/artist_livingink_psd.vtex",
        847436099: "s2r://panorama/images/hud/abilities/nano/nano_humanform_psd.vtex",
        852374872: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        852962635: "s2r://panorama/images/hud/abilities/engineer_fissure_2_activate_psd.vtex",
        855695370: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        895140205: "s2r://panorama/images/hud/abilities/mirage/mirage_sand_phantom_psd.vtex",
        911307831: "s2r://panorama/images/hud/abilities/priest/priest_grenade_psd.vtex",
        916959628: "s2r://panorama/images/hud/abilities/wraith_lift_psd.vtex",
        938149308: "s2r://panorama/images/hud/abilities/synth/synth_barrage_psd.vtex",
        948328221: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        957095276: "s2r://panorama/images/hud/abilities/cadence/cadence_ability_3_psd.vtex",
        994831172: "s2r://panorama/images/hud/abilities/magician/magician_animalcurse_psd.vtex",
        1009029159: "s2r://panorama/images/hud/abilities/nano/nano_catform_psd.vtex",
        1011349580: "s2r://panorama/images/hud/abilities/unicorn/unicorn_luminousflux_psd.vtex",
        1015591692: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1020817390: "s2r://panorama/images/hud/abilities/viscous/viscous_goo_punch_psd.vtex",
        1026127931: "s2r://panorama/images/hud/abilities/deadpack/deadpack_flight_psd.vtex",
        1033019133: "s2r://panorama/images/hud/abilities/drifter/drifter_thehunger_psd.vtex",
        1048488396: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        1065103387: "s2r://panorama/images/hud/abilities/giga_ball_psd.vtex",
        1069317536: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        1074714947: "s2r://panorama/images/hud/abilities/giga_static_psd.vtex",
        1080948381: "s2r://panorama/images/hud/abilities/haze/haze_fixation_psd.vtex",
        1083734528: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        1101238302: "s2r://panorama/images/hud/abilities/sumo/sumo_pork_bun_psd.vtex",
        1105433407: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        1128670012: "s2r://panorama/images/hud/abilities/duo/duo_attack_psd.vtex",
        1142270357: "s2r://panorama/images/hud/abilities/inferno_bomb_psd.vtex",
        1157620447: "s2r://panorama/images/hud/abilities/cadence/cadence_ability_1_psd.vtex",
        1168182161: "s2r://panorama/images/hud/abilities/drifter/darkness_psd.vtex",
        1169498311: "s2r://panorama/images/hud/abilities/baba/pigeon_hex_psd.vtex",
        1184405291: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1192327851: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1208692244: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1224118768: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1224888294: "s2r://panorama/images/hud/abilities/duo/duo_attack_psd.vtex",
        1233550373: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        1233782561: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_love_bites_psd.vtex",
        1235098866: "s2r://panorama/images/hud/abilities/astro/holliday_powder_keg_psd.vtex",
        1247583368: "s2r://panorama/images/hud/abilities/tengu/tengu_lightning_crash_psd.vtex",
        1264175662: "s2r://panorama/images/hud/abilities/drifter/drifter_stalkersmark_psd.vtex",
        1274698030: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1282689113: "s2r://panorama/images/hud/abilities/baba/threadsap_psd.vtex",
        1288133032: "s2r://panorama/images/hud/abilities/wraith_lift_psd.vtex",
        1307289689: "s2r://panorama/images/hud/abilities/spectre/blood_exchange_psd.vtex",
        1312339700: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1318429798: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1322882622: "s2r://panorama/images/hud/abilities/shiv/shiv_toss_psd.vtex",
        1336069669: "s2r://panorama/images/hud/abilities/mirage/mirage_tornado_psd.vtex",
        1366719170: "s2r://panorama/images/hud/abilities/chrono/chrono_time_wall_psd.vtex",
        1372322902: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1385849824: "s2r://panorama/images/hud/abilities/werewolf/werewolf_slamfire_psd.vtex",
        1388731643: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1389230689: "s2r://panorama/images/hud/abilities/chess/chessmaster_queen_psd.vtex",
        1400683724: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1410779535: "s2r://panorama/images/hud/abilities/kelvin/frozen_shelter_psd.vtex",
        1418303954: "s2r://panorama/images/hud/abilities/kelvin/ice_path_psd.vtex",
        1426567660: "s2r://panorama/images/hud/abilities/nano/nano_dash_psd.vtex",
        1430464147: "s2r://panorama/images/hud/abilities/nano/nano_warp_psd.vtex",
        1440185561: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        1454278799: "s2r://panorama/images/hud/abilities/grappler/grappler_regen_psd.vtex",
        1458044103: "s2r://panorama/images/hud/abilities/shiv/shiv_flash_psd.vtex",
        1469918191: "s2r://panorama/images/hud/abilities/viper/viper_snakedash_psd.vtex",
        1472593493: "s2r://panorama/images/hud/abilities/frank/frank_aura_of_suffering_psd.vtex",
        1531378655: "s2r://panorama/images/hud/abilities/tengu/tengu_tether_psd.vtex",
        1532069386: "s2r://panorama/images/hud/abilities/drifter/drifter_stalkersmark_psd.vtex",
        1537272748: "s2r://panorama/images/hud/abilities/shiv/shiv_bloodletting_psd.vtex",
        1566272751: "s2r://panorama/images/hud/abilities/chess/chessmaster_fork_psd.vtex",
        1568845221: "s2r://panorama/images/hud/abilities/familiar/familiar_tag_along_psd.vtex",
        1584495732: "s2r://panorama/images/hud/abilities/theboss/the_boss_protection_racket_psd.vtex",
        1593133799: "s2r://panorama/images/hud/abilities/inferno_deflect_psd.vtex",
        1594727071: "s2r://panorama/images/hud/abilities/viper/viper_petrifybola_psd.vtex",
        1613872264: "s2r://panorama/images/hud/abilities/rutger/rutger_cheat_death_psd.vtex",
        1619999260: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1627989937: "s2r://panorama/images/hud/abilities/ratking/ratking_flag_psd.vtex",
        1633429680: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1656913918: "s2r://panorama/images/hud/abilities/warden/warden_lock_down_psd.vtex",
        1681330920: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        1685078091: "s2r://panorama/images/hud/abilities/duo/duo_cancel_psd.vtex",
        1690335039: "s2r://panorama/images/hud/abilities/ability_activate_psd.vtex",
        1703045691: "s2r://panorama/images/hud/abilities/doorman/doorman_elevator_psd.vtex",
        1719512318: "s2r://panorama/images/hud/abilities/doorman/doorman_luggagetrolley_psd.vtex",
        1725685134: "s2r://panorama/images/hud/abilities/engineer_fissure_2_psd.vtex",
        1759542823: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        1764146857: "s2r://panorama/images/hud/abilities/priest/priest_shotgun_psd.vtex",
        1773588524: "s2r://panorama/images/hud/abilities/operative/operative_blindside_psd.vtex",
        1777250969: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        1777769116: "s2r://panorama/images/hud/abilities/necro/necro_coffin_psd.vtex",
        1792773251: "s2r://panorama/images/hud/abilities/punkgoat/goat_risingram_psd.vtex",
        1792983333: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        1796564033: "s2r://panorama/images/hud/abilities/hornet/vindicta_flight_psd.vtex",
        1815345037: "s2r://panorama/images/hud/abilities/hornet/vindicta_flight_psd.vtex",
        1831181190: "s2r://panorama/images/hud/abilities/astro/bounce_pad_psd.vtex",
        1835738020: "s2r://panorama/images/hud/abilities/shiv/shiv_killing_blow_psd.vtex",
        1841661392: "s2r://panorama/images/hud/abilities/punkgoat/goat_sigilslam_psd.vtex",
        1841901343: "s2r://panorama/images/hud/abilities/bookworm/bookworm_charge_psd.vtex",
        1842576017: "s2r://panorama/images/hud/abilities/wraith_aura_psd.vtex",
        1904698842: "s2r://panorama/images/hud/abilities/deadpack/deadpack_chimera_psd.vtex",
        1914797280: "s2r://panorama/images/hud/abilities/grappler/grappler_throw_sand_psd.vtex",
        1917840730: "s2r://panorama/images/hud/abilities/grappler/grappler_combo_psd.vtex",
        1928108461: "s2r://panorama/images/hud/abilities/bebop/bebop_hook_psd.vtex",
        1939833676: "s2r://panorama/images/hud/abilities/giga_static_psd.vtex",
        1950738949: "s2r://panorama/images/hud/abilities/unicorn/unicorn_shield_psd.vtex",
        1963397252: "s2r://panorama/images/hud/abilities/kelvin/ice_path_psd.vtex",
        1976701714: "s2r://panorama/images/hud/abilities/synth/synth_plasma_flux_psd.vtex",
        1991038380: "s2r://panorama/images/hud/abilities/trapper/trapper_spider_wave_psd.vtex",
        1999680326: "s2r://panorama/images/hud/abilities/wraith_card_trick_psd.vtex",
        2000761890: "s2r://panorama/images/hud/abilities/magician/magician_magicbolt_psd.vtex",
        2001589780: "s2r://panorama/images/hud/abilities/necro/necro_hands_psd.vtex",
        2003165630: "s2r://panorama/images/hud/abilities/baba/teapot_brew_psd.vtex",
        2006773718: "s2r://panorama/images/hud/abilities/fencer/fencer_riposte_psd.vtex",
        2031714424: "s2r://panorama/images/hud/abilities/sumo/sumo_quantum_psd.vtex",
        2043074967: "s2r://panorama/images/hud/abilities/frank/frank_pain_battery_psd.vtex",
        2048438176: "s2r://panorama/images/hud/abilities/hornet/hornet_crow_psd.vtex",
        2052252881: "s2r://panorama/images/hud/abilities/tokamak/tokamak_blinding_radiance_psd.vtex",
        2052857081: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2054144742: "s2r://panorama/images/hud/abilities/nano/nano_shadow_pulse_psd.vtex",
        2061574352: "s2r://panorama/images/hud/abilities/giga_storm_psd.vtex",
        2067539397: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2074867748: "s2r://panorama/images/hud/abilities/phalanx_beef_psd.vtex",
        2082403219: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2086284285: "s2r://panorama/images/hud/abilities/thumper/thumper_ability_2_psd.vtex",
        2142213586: "s2r://panorama/images/hud/abilities/magician/magician_animalcurse_psd.vtex",
        2142734020: "s2r://panorama/images/hud/abilities/engineer_resupply_psd.vtex",
        2153275594: "s2r://panorama/images/hud/abilities/wrecker/wrecking_ball_psd.vtex",
        2173193859: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_sanguine_retreat_psd.vtex",
        2219528978: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        2221949202: "s2r://panorama/images/hud/abilities/mirage/mirage_sand_phantom_psd.vtex",
        2240607294: "s2r://panorama/images/hud/abilities/astro/holliday_bounce_pad_psd.vtex",
        2247993425: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2322200384: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2351041382: "s2r://panorama/images/hud/abilities/kelvin/ice_beam_psd.vtex",
        2362587754: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2364803451: "s2r://panorama/images/hud/abilities/spectre/death_tax_psd.vtex",
        2366960452: "s2r://panorama/images/hud/abilities/yamato/yamato_crimson_slash_psd.vtex",
        2372182196: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2373292985: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2396527575: "s2r://panorama/images/hud/abilities/familiar/familiar_sleep_psd.vtex",
        2398133749: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_sanguine_retreat_psd.vtex",
        2406758797: "s2r://panorama/images/hud/abilities/grappler/grappler_spin_psd.vtex",
        2414191464: "s2r://panorama/images/hud/abilities/haze/haze_smoke_bomb_psd.vtex",
        2424652896: "s2r://panorama/images/hud/abilities/chess/chessmaster_rook_psd.vtex",
        2443795083: "s2r://panorama/images/hud/abilities/warden/warden_crowd_control_psd.vtex",
        2460791803: "s2r://panorama/images/hud/abilities/shiv/shiv_toss_psd.vtex",
        2462670856: "s2r://panorama/images/hud/abilities/necro/necro_skull_psd.vtex",
        2463759749: "s2r://panorama/images/hud/abilities/fencer/fencer_riposte_attack_psd.vtex",
        2487769573: "s2r://panorama/images/hud/abilities/chess/chessmaster_undoqueen_psd.vtex",
        2489807574: "s2r://panorama/images/hud/abilities/thumper/thumper_ability_3_psd.vtex",
        2493171901: "s2r://panorama/images/hud/abilities/wrecker/wrecking_crew_psd.vtex",
        2500675101: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2510227556: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        2516700978: "s2r://panorama/images/hud/abilities/artist/artist_landscape_psd.vtex",
        2521299219: "s2r://panorama/images/hud/abilities/wraith_lift_psd.vtex",
        2521902222: "s2r://panorama/images/hud/abilities/bebop/bebop_sticky_bomb_psd.vtex",
        2524015798: "s2r://panorama/images/hud/abilities/rutger/rutger_cheat_death_psd.vtex",
        2554327994: "s2r://panorama/images/hud/abilities/drifter/drifter_terror_psd.vtex",
        2559648467: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2561043068: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        2563620507: "s2r://panorama/images/hud/abilities/thumper/thumper_ability_4_psd.vtex",
        2565763509: "s2r://panorama/images/hud/abilities/werewolf/werewolf_bite_psd.vtex",
        2566573207: "s2r://panorama/images/hud/abilities/yamato/yamato_flying_strike_psd.vtex",
        2590796390: "s2r://panorama/images/hud/abilities/unicorn/unicorn_orb_psd.vtex",
        2603013853: "s2r://panorama/images/hud/abilities/deadpack/deadpack_salvo_psd.vtex",
        2604653402: "s2r://panorama/images/hud/abilities/mirage/mirage_teleport_psd.vtex",
        2605250528: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2610344982: "s2r://panorama/images/hud/abilities/inferno_molotov_psd.vtex",
        2613762411: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2614530871: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2619369142: "s2r://panorama/images/hud/abilities/mirage/mirage_fire_beetles_psd.vtex",
        2627122290: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2656490109: "s2r://panorama/images/hud/abilities/warden/warden_crowd_control_psd.vtex",
        2660222379: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2670099061: "s2r://panorama/images/hud/abilities/lash/lash_lash_psd.vtex",
        2674556961: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2675680636: "s2r://panorama/images/hud/abilities/trapper/trapper_poison_jar_psd.vtex",
        2697859853: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2702908623: "s2r://panorama/images/hud/abilities/warden/warden_riot_protocol_psd.vtex",
        2717130900: "s2r://panorama/images/hud/abilities/werewolf/werewolf_jumpback_psd.vtex",
        2750845124: "s2r://panorama/images/hud/abilities/spectre/life_drain_psd.vtex",
        2751689917: "s2r://panorama/images/hud/abilities/warden/warden_high_alert_psd.vtex",
        2792879300: "s2r://panorama/images/hud/abilities/haze/haze_fixation_psd.vtex",
        2794662248: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2824119765: "s2r://panorama/images/hud/abilities/bull_charge_psd.vtex",
        2824729668: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        2833514487: "s2r://panorama/images/hud/abilities/tokamak/tokamak_blinding_radiance_psd.vtex",
        2839987102: "s2r://panorama/images/hud/abilities/hornet/hornet_assassinate_psd.vtex",
        2840115251: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2867233108: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2876116869: "s2r://panorama/images/hud/abilities/trapper/trapper_spider_wave_psd.vtex",
        2903891855: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2917891787: "s2r://panorama/images/hud/abilities/chrono/chrono_swap_psd.vtex",
        2918874166: "s2r://panorama/images/hud/abilities/priest/priest_crossbow_psd.vtex",
        2935955509: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2948410412: "s2r://panorama/images/hud/abilities/haze/haze_sleep_dagger_psd.vtex",
        2949458312: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        2950623773: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        2954330093: "s2r://panorama/images/hud/abilities/synth/synth_affliction_psd.vtex",
        2975289954: "s2r://panorama/images/hud/abilities/familiar/familiar_tag_along2_psd.vtex",
        2981692841: "s2r://panorama/images/hud/abilities/wraith_lift_psd.vtex",
        2984400727: "s2r://panorama/images/hud/abilities/theboss/the_boss_hired_muscle_psd.vtex",
        2995140627: "s2r://panorama/images/hud/abilities/inferno_passive_psd.vtex",
        3002308408: "s2r://panorama/images/hud/abilities/ratking/ratking_grenade_psd.vtex",
        3021389868: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3023323617: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3054993162: "s2r://panorama/images/hud/abilities/bookworm/bookworm_blindinglight_psd.vtex",
        3089858203: "s2r://panorama/images/hud/abilities/bebop/bebop_uppercut_psd.vtex",
        3104292528: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3108273022: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        3117047651: "s2r://panorama/images/hud/abilities/werewolf/werewolf_tailwhack_psd.vtex",
        3120550633: "s2r://panorama/images/hud/abilities/drifter/drifter_claw_psd.vtex",
        3122124161: "s2r://panorama/images/hud/abilities/baba/strafing_run_psd.vtex",
        3123925900: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3133377790: "s2r://panorama/images/hud/abilities/engineer_turret_psd.vtex",
        3156905386: "s2r://panorama/images/hud/abilities/magician/magician_magicbolt_psd.vtex",
        3190606822: "s2r://panorama/images/hud/abilities/astro/holliday_spirit_lasso_psd.vtex",
        3200615766: "s2r://panorama/images/hud/abilities/drifter/drifter_terror_psd.vtex",
        3204148430: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3214055642: "s2r://panorama/images/hud/abilities/necro/necro_skull_psd.vtex",
        3219375905: "s2r://panorama/images/hud/abilities/kali/kali_speed_burst_psd.vtex",
        3230530872: "s2r://panorama/images/hud/abilities/spectre/geist_dagger_psd.vtex",
        3232290270: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        3242902780: "s2r://panorama/images/hud/abilities/archer/archer_guided_arrow_psd.vtex",
        3247040238: "s2r://panorama/images/hud/abilities/viscous/viscous_goo_ball_psd.vtex",
        3248109871: "s2r://panorama/images/hud/abilities/tokamak/tokamak_hot_shot_psd.vtex",
        3255651252: "s2r://panorama/images/hud/abilities/yamato/yamato_power_slash_psd.vtex",
        3283820257: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3296031213: "s2r://panorama/images/hud/abilities/punkgoat/goat_blasted_psd.vtex",
        3299584775: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3303049331: "s2r://panorama/images/hud/abilities/bebop/bebop_sticky_bomb_psd.vtex",
        3319782965: "s2r://panorama/images/hud/abilities/yamato/yamato_blinding_steel_psd.vtex",
        3322902852: "s2r://panorama/images/hud/abilities/trapper/trapper_spider_shield_psd.vtex",
        3326957253: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3334760137: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3338528319: "s2r://panorama/images/hud/abilities/bebop/bebop_sticky_bomb_psd.vtex",
        3356256357: "s2r://panorama/images/hud/abilities/cadence/cadence_ability_4_psd.vtex",
        3359246481: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        3360792911: "s2r://panorama/images/hud/abilities/trapper/trapper_web_wall_psd.vtex",
        3379486147: "s2r://panorama/images/hud/abilities/vampirebat/vampirebat_nox_nostra_psd.vtex",
        3380228790: "s2r://panorama/images/hud/abilities/engineer_fissure_2_activate_psd.vtex",
        3389503777: "s2r://panorama/images/hud/abilities/artist/artist_brush_psd.vtex",
        3403409980: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3415298717: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3422822440: "s2r://panorama/images/hud/abilities/wrecker/scrap_blast_psd.vtex",
        3426178920: "s2r://panorama/images/hud/abilities/mirage/mirage_sunfire_cataclysm_psd.vtex",
        3427093887: "s2r://panorama/images/hud/abilities/nurse/medicine_bag_psd.vtex",
        3428732129: "s2r://panorama/images/hud/abilities/viper/viper_venom_psd.vtex",
        3433765565: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3443575800: "s2r://panorama/images/hud/abilities/unicorn/unicorn_flare_psd.vtex",
        3449758496: "s2r://panorama/images/hud/abilities/kelvin/freezing_grenade_psd.vtex",
        3452399392: "s2r://panorama/images/hud/abilities/archer/archer_power_jump_psd.vtex",
        3467292895: "s2r://panorama/images/hud/abilities/nano/nano_warp_psd.vtex",
        3491113888: "s2r://panorama/images/hud/abilities/astro/gravity_lasso_psd.vtex",
        3493884851: "s2r://panorama/images/hud/abilities/frank/frank_shocking_reanimation_psd.vtex",
        3503044146: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        3516947824: "s2r://panorama/images/hud/abilities/inferno_dash_psd.vtex",
        3534684567: "s2r://panorama/images/hud/abilities/drifter/drifter_teleport_psd.vtex",
        3534969709: "s2r://panorama/images/hud/abilities/giga_chain_psd.vtex",
        3553292912: "s2r://panorama/images/hud/abilities/bookworm/bookworm_defendandfight_psd.vtex",
        3561817145: "s2r://panorama/images/hud/abilities/lash/lash_death_slam_psd.vtex",
        3571834135: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3577477084: "s2r://panorama/images/hud/abilities/theboss/the_boss_shakedown_psd.vtex",
        3610020756: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3612874202: "s2r://panorama/images/hud/abilities/artist/artist_portrait_psd.vtex",
        3621314027: "s2r://panorama/images/hud/abilities/nurse/nurse_vapors_psd.vtex",
        3632058121: "s2r://panorama/images/hud/abilities/nano/nano_tunnel_vision_psd.vtex",
        3642273386: "s2r://panorama/images/hud/abilities/tengu/tengu_stone_form_psd.vtex",
        3672737523: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3681399397: "s2r://panorama/images/hud/abilities/ratking/ratking_swarm_psd.vtex",
        3692321247: "s2r://panorama/images/hud/abilities/familiar/familiar_pillow_psd.vtex",
        3706135393: "s2r://panorama/images/hud/abilities/shiv/shiv_gather_foes_psd.vtex",
        3708354687: "s2r://panorama/images/hud/abilities/punkgoat/punkgoat_capricious_psd.vtex",
        3720109443: "s2r://panorama/images/hud/abilities/doorman/doorman_doorwayclose_psd.vtex",
        3724628144: "s2r://panorama/images/hud/abilities/artist/artist_landscapeend_psd.vtex",
        3727084744: "s2r://panorama/images/hud/abilities/frank/frank_jump_start_psd.vtex",
        3733594387: "s2r://panorama/images/hud/abilities/mirage/mirage_fire_beetles_psd.vtex",
        3745177128: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3747867012: "s2r://panorama/images/hud/abilities/synth/synth_pulse_psd.vtex",
        3760705623: "s2r://panorama/images/hud/abilities/sumo/sumo_stomp_psd.vtex",
        3762861984: "s2r://panorama/images/hud/abilities/punkgoat/goat_chaingang_psd.vtex",
        3788152387: "s2r://panorama/images/hud/abilities/viscous/viscous_restorative_goo_psd.vtex",
        3793541808: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        3803152704: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        3819597066: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        3826390464: "s2r://panorama/images/hud/abilities/kelvin/frozen_shelter_psd.vtex",
        3832675871: "s2r://panorama/images/hud/abilities/bebop/bebop_hyper_beam_psd.vtex",
        3850113264: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3861289372: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3867044190: "s2r://panorama/images/hud/abilities/werewolf/werewolf_wolfforward_psd.vtex",
        3875361929: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        3908497730: "s2r://panorama/images/hud/abilities/theboss/the_boss_setting_sun_psd.vtex",
        3914911135: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        3923533266: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        3954890388: "s2r://panorama/images/hud/abilities/sumo/sumo_charge_psd.vtex",
        3962304265: "s2r://panorama/images/hud/abilities/shiv/shiv_prison_dance_psd.vtex",
        3983754897: "s2r://panorama/images/hud/abilities/werewolf/werewolf_bola_psd.vtex",
        4009459244: "s2r://panorama/images/hud/abilities/werewolf/werewolf_wolfforward_psd.vtex",
        4011110259: "s2r://panorama/images/hud/abilities/chess/chessmaster_bishop_psd.vtex",
        4016285240: "s2r://panorama/images/hud/abilities/ability_activate_psd.vtex",
        4050229048: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        4062064977: "s2r://panorama/images/hud/abilities/wrecker/wrecking_ball_psd.vtex",
        4072270083: "s2r://panorama/images/hud/abilities/bull_drain_psd.vtex",
        4081368554: "s2r://panorama/images/hud/abilities/slork/slork_invis_psd.vtex",
        4081662205: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        4101890370: "s2r://panorama/images/hud/abilities/engineer_rockets_psd.vtex",
        4110547059: "s2r://panorama/images/hud/abilities/necro/necro_gravestone_psd.vtex",
        4111222521: "s2r://panorama/images/hud/abilities/tengu/tengu_storm_flask_psd.vtex",
        4131517918: "s2r://panorama/images/hud/abilities/nano/nano_clustergrenade_psd.vtex",
        4147641675: "s2r://panorama/images/hud/abilities/wraith_teleport_psd.vtex",
        4179229681: "s2r://panorama/images/hud/abilities/astro/holliday_crackshot_psd.vtex",
        4180486641: "s2r://panorama/images/hud/abilities/chess/chessmaster_knight_psd.vtex",
        4182904284: "s2r://panorama/images/hud/abilities/rutger/rutger_rocket_launcher_psd.vtex",
        4197612718: "s2r://panorama/images/hud/abilities/nano/nano_roller_bomb_psd.vtex",
        4206531918: "s2r://panorama/images/hud/abilities/viscous/viscous_goo_sphere_psd.vtex",
        4220996204: "s2r://panorama/images/hud/abilities/melee_damage_psd.vtex",
        4260284622: "s2r://panorama/images/hud/abilities/kali/kali_oscilloblade_psd.vtex"
    };

    // Both the preview and opt-in private sync use the native copy action.
    function createQuietCopy(life, selectedBuild) {
        const { findChildByClass, isAlive, setClass } = QOL.core.panel;
        let owner = null;
        let toast = null;
        let visible = true;
        let timer = null;
        function restore() {
            setClass(owner, "CopyToast", false);
            if (isAlive(toast)) toast.visible = visible;
            owner = toast = timer = null;
        }
        life.onDispose(restore);
        return dispatch => {
            const next = selectedBuild();
            const label = findChildByClass(next, "ClipboardToast");
            if (timer) life.cancel(timer);
            if (owner !== next || label !== toast) {
                restore();
                owner = next;
                toast = label;
                if (toast) {
                    visible = toast.visible;
                    toast.visible = false;
                }
            }
            timer = life.schedule(1.7, restore);
            dispatch();
        };
    }
    Object.assign(feature, { BUILD_GEM_ANNOTATIONS, BUILD_GEM_ICONS, createQuietCopy });
})();

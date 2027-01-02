"use strict";
// Panorama snippet grammar: exactly one top-level panel. Keep this local,
// strict and structural; never infer missing native bindings from a regex hit.
function attributes(raw) {
    const out = {};
    let rest = raw;
    while (rest.trim()) {
        const match = /^\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(rest);
        if (!match || Object.hasOwn(out, match[1])) throw Error("Invalid snippet attributes");
        out[match[1]] = match[2] ?? match[3];
        rest = rest.slice(match[0].length);
    }
    return out;
}
function snippetBodies(layout) {
    const clean = layout.replace(/<!--[\s\S]*?-->/g,m=>m.replace(/[^\n]/g," "));
    const replies=[], open=/<snippet\b([^<>]*?)(\/?)>/g, close=/<\/snippet\s*>/g;
    let m;
    while ((m=open.exec(clean))) {
        const name=attributes(m[1]).name, line=clean.slice(0,m.index).split("\n").length;
        if(m[2]) { replies.push({name,body:"",line});continue; }
        close.lastIndex=open.lastIndex;
        const end=close.exec(clean);
        if(!end)throw Error("Unterminated snippet "+(name||""));
        const body=clean.slice(open.lastIndex,end.index);
        if(/<snippet\b/.test(body))throw Error("Nested snippet "+(name||""));
        replies.push({name,body,line});open.lastIndex=close.lastIndex;
    }
    return replies;
}
function singleRoot(body) {
    const source=body.replace(/<!--[\s\S]*?-->/g,""), roots=[], stack=[];
    for (let at=0; at<source.length;) {
        if (/\s/.test(source[at])) { at++; continue; }
        if (source[at]!=="<") throw Error("Snippet must contain panel elements only");
        let end=at+1, quote="";
        for (;end<source.length;end++) {
            const c=source[end];
            if (quote) { if (c===quote) quote=""; }
            else if (c==='"'||c==="'") quote=c;
            else if (c===">") break;
        }
        if (end===source.length || quote) throw Error("Unterminated snippet element");
        const tag=source.slice(at+1,end).trim(); at=end+1;
        if (tag.startsWith("/")) {
            if (!stack.length || stack.pop().type!==tag.slice(1).trim()) throw Error("Unbalanced snippet element");
            continue;
        }
        const closed=tag.endsWith("/"), open=closed?tag.slice(0,-1).trimEnd():tag;
        const m=/^([A-Za-z_][\w:.-]*)([\s\S]*)$/.exec(open);
        if (!m) throw Error("Invalid snippet element");
        const node={type:m[1],attrs:attributes(m[2]),children:[]};
        (stack.length?stack.at(-1).children:roots).push(node);
        if (!closed) stack.push(node);
    }
    if (stack.length || roots.length!==1 || ["root","styles","scripts","include","snippet","snippets"].includes(roots[0].type)) throw Error("Expected single panel child of snippet");
    return roots[0];
}
function readSnippet(layout,name) {
    const matches=snippetBodies(layout).filter(s=>s.name===name);
    if(matches.length!==1) throw Error("Expected exactly one named snippet: "+name);
    return singleRoot(matches[0].body);
}
function parseShopStatsSnippet(layout) {
    try {
        const root=readSnippet(layout,"QlShopStatsCards");
        if(root.type!=="Panel"||Object.keys(root.attrs).length!==1||root.attrs.class!=="QlShopStatsCards"||root.children.length!==3)return null;
        const names=["Weapon","Armor","Tech"];
        if(!root.children.every((n,i)=>n.type==="CitadelHeroStats"+names[i]&&n.attrs.id==="QlShop"+names[i]&&
            n.attrs.class==="QlShopStatCard"&&n.attrs.bonus_type===names[i]&&Object.keys(n.attrs).length===3&&!n.children.length))return null;
        return root;
    } catch { return null; }
}
module.exports={snippetBodies,singleRoot,readSnippet,parseShopStatsSnippet};

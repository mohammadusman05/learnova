import React, { useState, useEffect, useRef } from 'react';
import { ME, graphEngine, UNLOCK_THRESHOLD, MASTERY_THRESHOLD } from './utils.js';
import { conceptDocIds } from './conceptExtraction.js';
import { confirmLink, removeLink, flipLink, addLink, recheckAllLinks, linkOneConcept, linksCsv, evidenceLabel } from './prereqLinks.js';
import { makeCaller } from './claudeApi.js';
import { isAdaptive } from './studyMode.js';
import { buildGraphView, matchesFilter, layerColor, layerName, listNames } from './graphView.js';

// TA point 12: how sure we are about a link
const LinkBadge = ({ e }) => {
  if (e.checkedBy === "person") return <span className="tag tag-green" style={{fontSize:9}}>✓ CHECKED BY PERSON</span>;
  if (e.confidence === "high") return <span className="tag tag-teal" style={{fontSize:9}}>HIGH CONFIDENCE</span>;
  if (e.confidence === "medium") return <span className="tag tag-yellow" style={{fontSize:9}}>MEDIUM CONFIDENCE</span>;
  if (e.confidence === "low") return <span className="tag tag-coral" style={{fontSize:9}}>LOW CONFIDENCE</span>;
  return <span className="tag" style={{fontSize:9,background:"var(--s3)",color:"var(--t3)",borderColor:"var(--b1)"}}>NOT CHECKED</span>;
};

// ── small line icons ──
const Svg = ({ children, size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconRefresh = (p) => <Svg {...p}><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 4v5h-5"/></Svg>;
const IconDownload = (p) => <Svg {...p}><path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/></Svg>;
const IconLock = (p) => <Svg {...p}><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></Svg>;
const IconFlag = (p) => <Svg {...p}><path d="M6 21V4"/><path d="M6 4h11l-2.5 4.5L17 13H6"/></Svg>;
const IconCheck = (p) => <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5"/></Svg>;

// mastery ring with the number inside
const ScoreRing = ({ score, size = 40 }) => {
  const sw = 3.5, r = (size - sw) / 2, circ = 2 * Math.PI * r;
  return (
    <div className="kg-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)", display: "block" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef0f3" strokeWidth={sw} />
        {score > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--coral)" strokeWidth={sw}
          strokeDasharray={circ} strokeDashoffset={circ - (score / 100) * circ} strokeLinecap="round" />}
      </svg>
      <span>{score}</span>
    </div>
  );
};

// ── one concept card ──
const ConceptCard = ({ i, view, selected, dim, onToggle, onStudy, onRecheck, check, busy }) => {
  const isNext = view.nextUp?.id === i.id;
  const feeds = !isNext && view.feeds.has(i.id);
  const status = i.locked ? "Locked" : ME.getLevel(i.score).label;
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const left = i.goal ? `Final goal of this ${view.docId ? "PDF" : "subject"}`
    : i.opensIn.length ? `Opens at ${UNLOCK_THRESHOLD}% in ${listNames(i.opensIn)}`
    : i.notLinked ? "Not linked yet"
    : i.unlocks ? `Unlocks ${i.unlocks}` : "Unlocks nothing yet";
  const checking = check?.id === i.id && check.status === "working";
  const cls = ["kg-card", isNext && "kg-next", feeds && "kg-feeds", i.locked && "kg-locked", selected && "kg-selected", dim && "kg-dim"].filter(Boolean).join(" ");
  return (
    <div className={cls} data-concept={i.name} role="button" tabIndex={0} onClick={onToggle}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onToggle(); } }}>
      <div className="kg-card-head">
        {i.locked && i.score === 0
          ? <div className="kg-icon">{i.goal ? <IconFlag size={16} /> : <IconLock size={16} />}</div>
          : <ScoreRing score={i.score} />}
        <div className="kg-card-title">
          <div className="kg-name">{i.name}</div>
          <div className="kg-level">{i.goal ? `Goal · ${status}` : status}</div>
        </div>
        {isNext && <span className="kg-next-badge">Next up</span>}
      </div>
      <div className="kg-label">NEEDS</div>
      <div className="kg-needs">
        {i.prereqs.length === 0
          ? (i.notLinked ? <span className="kg-chip kg-chip-none">No links found</span> : <span className="kg-start">Nothing — start here</span>)
          : i.prereqs.map(p => !view.adaptive
            ? <span key={p.id} className="kg-chip">{p.name}</span>
            : p.cleared
              ? <span key={p.id} className="kg-chip kg-chip-ok"><IconCheck size={12} />{p.name}</span>
              : <span key={p.id} className="kg-chip kg-chip-lock"><IconLock size={11} />{p.name}{p.score > 0 ? ` · ${p.score}%` : ""}</span>)}
      </div>
      <div className="kg-foot">
        {isNext ? (<>
          <div className="kg-next-text">{view.nextUp.text}</div>
          <button className="kg-study" onClick={stop(() => onStudy && onStudy(i.id))}>Study now</button>
        </>) : (
          <div className="kg-foot-row">
            <span>{left}</span>
            {feeds ? <span className="kg-feeds-text" title={`Feeds ${view.nextName}`}>Feeds {view.nextName}</span>
              : i.notLinked && onRecheck ? <button className="kg-link-btn kg-recheck-one" disabled={busy} onClick={stop(() => onRecheck(i.id))}>{checking ? "Checking…" : "Re-check"}</button>
              : null}
          </div>
        )}
        {check?.id === i.id && check.status !== "working" && <div className={`kg-check-msg${check.ok ? "" : " kg-check-warn"}`}>{check.text}</div>}
      </div>
    </div>
  );
};

const SEG_STATUS = { done: "Done", progress: "In progress", locked: "Locked", new: "Not started" };
const FILTERS = [["all", "All"], ["done", "Done"], ["progress", "In progress"], ["locked", "Locked"], ["notLinked", "Not linked"]];

const KnowledgeGraph = ({ subject, filterDocId, onGraphChange, onStudy, onRecheckOne, oneCheck, busy }) => {
  const { graph } = subject;
  const docs = subject.docs || [];
  const adaptive = isAdaptive(subject);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("all");
  const [addId, setAddId] = useState("");
  const [linkMsg, setLinkMsg] = useState("");
  const [hoverSeg, setHoverSeg] = useState(null);   // the progress box the pointer is on (shows its concept name)

  // Reset on doc change
  useEffect(() => { setSelected(null); setFilter("all"); }, [filterDocId]);
  useEffect(() => { setAddId(""); setLinkMsg(""); }, [selected]);

  // person's decisions on links (point 12)
  const change = (r) => { if (r.error) { setLinkMsg(r.error); return; } setLinkMsg(""); onGraphChange && onGraphChange(r.graph); };

  const view = { ...buildGraphView(subject, { docId: filterDocId, adaptive }), docId: filterDocId };
  if (view.concepts.length === 0) return (
    <div className="empty" style={{padding:"40px 20px"}}>
      <div className="empty-icon">⬡</div>
      <div className="ts t3">{filterDocId?"No concepts found for this document":"Upload a lecture to build your knowledge graph"}</div>
    </div>
  );

  const chips = FILTERS.filter(([k]) => adaptive || k !== "locked");
  const active = chips.some(([k]) => k === filter) ? filter : "all";
  const selConcept = selected ? graph.nodes[selected] : null;
  const lit = selConcept ? view.needsAll(selected) : null;
  const toggle = (id) => setSelected(s => s === id ? null : id);
  const barIds = view.rows.flat();
  const segClass = (id) => view.info[id].status === "done" ? " kg-seg-done" : view.info[id].status === "progress" ? " kg-seg-progress" : "";

  // Selected concept: prerequisites with reason, lecture evidence and confidence; Confirm / Flip / Remove / Add (point 12)
  const panel = () => {
    const li = view.layerOf[selConcept.id] ?? 0;
    const color = layerColor(li);
    const pre = (graph.edges || []).filter(e => e.target === selConcept.id && e.type === "prerequisite" && graph.nodes[e.source]);
    const unlocks = (graph.edges || []).filter(e => e.source === selConcept.id && e.type === "prerequisite" && graph.nodes[e.target]);
    const existing = new Set(pre.map(e => e.source));
    const options = Object.values(graph.nodes).filter(c => c.id !== selConcept.id && !existing.has(c.id) && !graphEngine.wouldCreateCycle(graph, c.id, selConcept.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    return (
      <div className="card kg-detail fade" style={{borderColor:color+"80"}}>
        <div className="f ac g12 mb8">
          <div style={{width:10,height:10,borderRadius:"50%",background:color,flexShrink:0}}/>
          <div style={{fontSize:15,fontWeight:700}}>{selConcept.name}</div>
          <div className="tag" style={{background:color+"20",color,borderColor:color+"50",fontSize:9}}>{layerName(li, view.maxLayer).toUpperCase()}</div>
          <button className="btn btn-ghost btn-xs kg-detail-close" style={{marginLeft:"auto"}} onClick={() => setSelected(null)}>✕ Close</button>
        </div>
        <div className="ts t2 mb12" style={{lineHeight:1.7}}>{selConcept.definition}</div>
        <div className="mb8">
          <div className="txs t3 tm mb4">PREREQUISITES{pre.length===0?" — none":""}</div>
          {pre.map(e => {
            const pName = graph.nodes[e.source]?.name;
            return (
              <div key={e.source} className="link-row" style={{border:"1px solid var(--b1)",borderRadius:10,padding:"8px 10px",marginBottom:6}}>
                <div className="f ac jb fw" style={{gap:8}}>
                  <div className="f ac fw g8">
                    <div className="tag tag-coral" style={{cursor:"pointer"}} onClick={() => setSelected(e.source)}>{pName}</div>
                    <LinkBadge e={e}/>
                    {e.origin==="across-pdfs"&&<span className="tag" style={{fontSize:9,background:"#eff6ff",color:"#2563eb",borderColor:"#bfdbfe"}}>ACROSS PDFs</span>}
                  </div>
                  {onGraphChange&&<div className="f g8">
                    {e.checkedBy!=="person"&&<button className="btn btn-secondary btn-xs" title="This link is right" onClick={()=>change({graph:confirmLink(graph,e.source,e.target)})}>✓ Confirm</button>}
                    <button className="btn btn-secondary btn-xs" title="The direction is wrong" onClick={()=>change(flipLink(graph,docs,e.source,e.target))}>⇄ Flip</button>
                    <button className="btn btn-danger btn-xs" title="This link is wrong" onClick={()=>change({graph:removeLink(graph,e.source,e.target)})}>✕ Remove</button>
                  </div>}
                </div>
                {e.reason&&<div className="txs t2" style={{marginTop:6,lineHeight:1.5}}>Why: {e.reason}</div>}
                <div className="txs t3 tm" style={{marginTop:4,lineHeight:1.5}}>
                  {e.evidence?`📄 “${pName}” is mentioned on ${evidenceLabel(e.evidence)}`:"📄 not mentioned in the lecture text"}
                  {e.checkNote?` · Checker: ${e.checkNote}`:""}
                </div>
              </div>
            );
          })}
          {onGraphChange&&(
            <div className="f ac fw g8 mt8">
              <select className="input-full" style={{width:"auto",maxWidth:320,padding:"6px 10px",fontSize:12}} value={addId} onChange={ev=>setAddId(ev.target.value)}>
                <option value="">+ Add a prerequisite…</option>
                {options.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className="btn btn-secondary btn-xs" disabled={!addId} onClick={()=>{ change(addLink(graph,docs,addId,selConcept.id)); setAddId(""); }}>Add</button>
            </div>
          )}
          {linkMsg&&<div className="txs mt8" style={{color:"#b45309"}}>⚠ {linkMsg}</div>}
        </div>
        {unlocks.length>0&&(
          <div>
            <div className="txs t3 tm mb4">UNLOCKS</div>
            <div className="f fw g8">
              {unlocks.map(e=>(
                <div key={e.target} className="tag" style={{cursor:"pointer",background:"#f0fdf4",color:"#16a34a",borderColor:"#86efac"}} onClick={()=>setSelected(e.target)}>{graph.nodes[e.target]?.name}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  let panelShown = false, anyRow = false;
  const rows = view.rows.map((ids, li) => {
    const visible = ids.filter(id => matchesFilter(view.info[id], active));
    if (!visible.length) return null;
    anyRow = true;
    const doneN = ids.filter(id => view.info[id].done).length;
    const color = layerColor(li);
    const panelHere = !!selConcept && visible.includes(selected);
    if (panelHere) panelShown = true;
    return (
      <React.Fragment key={li}>
        <div className="kg-row">
          <div className="kg-rail">
            <i className="kg-dot" style={{background:color}}/>
            <div className="kg-rail-label" style={{color}}>{layerName(li, view.maxLayer).toUpperCase()}</div>
            <div className="kg-rail-sub">{doneN} of {ids.length} done</div>
            <div className="kg-rail-bar"><span style={{width:`${ids.length ? (doneN / ids.length) * 100 : 0}%`}}/></div>
          </div>
          <div className="kg-cards">
            {visible.map(id => (
              <ConceptCard key={id} i={view.info[id]} view={view} selected={selected === id} dim={!!lit && !lit.has(id)}
                onToggle={() => toggle(id)} onStudy={onStudy} onRecheck={onRecheckOne} check={oneCheck} busy={busy}/>
            ))}
          </div>
        </div>
        {panelHere && panel()}
      </React.Fragment>
    );
  });

  return (
    <div>
      {/* progress + filters */}
      <div className="card kg-progress">
        <div className="kg-progress-left">
          <div className="kg-progress-title">
            <b>{view.counts.done} of {view.counts.all} concepts done</b>
            <span>Tap a card to light up what it needs</span>
          </div>
          <div className="kg-bar" style={{"--n": String(barIds.length)}}>{/* one row for a few concepts; wraps onto more rows for many, every box at least 8 px */}
            {barIds.map(id => <span key={id} className={`kg-seg${segClass(id)}${hoverSeg === id ? " kg-seg-hover" : ""}`} title={`${view.info[id].name} · ${view.info[id].score}%`}
              onMouseEnter={() => setHoverSeg(id)} onMouseLeave={() => setHoverSeg(h => (h === id ? null : h))}/>)}
          </div>
          {/* one line of fixed height, so pointing at a box never moves the boxes (no jumping) */}
          <div className="kg-seg-line">
            {hoverSeg && view.info[hoverSeg]
              ? <><b>{view.info[hoverSeg].name}</b> · {view.info[hoverSeg].score}% · {SEG_STATUS[view.info[hoverSeg].status] || "Not started"}</>
              : "Each box is one concept — point at a box to see which"}
          </div>
          <div className="kg-legend">
            <span><i className="kg-sw kg-seg-done"/>Done ({MASTERY_THRESHOLD}%+)</span>
            <span><i className="kg-sw kg-seg-progress"/>In progress</span>
            <span><i className="kg-sw"/>{adaptive ? "Not started or locked" : "Not started"}</span>
          </div>
        </div>
        <div className="kg-filters">
          {chips.map(([k, label]) => (
            <button key={k} className={`kg-filter${active === k ? " active" : ""}`} data-filter={k} onClick={() => setFilter(k)}>
              {label} · {k === "all" ? view.counts.all : view.counts[k]}
            </button>
          ))}
        </div>
      </div>

      {/* one row per layer */}
      <div className="kg-rows">
        {rows}
        {!anyRow && <div className="empty" style={{padding:"28px 20px"}}><div className="ts t3">No concepts match this filter.</div></div>}
      </div>
      {selConcept && !panelShown && panel()}
    </div>
  );
};

const GraphScreen = ({ subject, onUpdate, apiKey, onSelect }) => {
  const [activeTab, setActiveTab] = useState("full");
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [recheckMsg, setRecheckMsg] = useState(null);
  const [oneCheck, setOneCheck] = useState(null);   // "Re-check" on one Not-linked card
  const latest = useRef(subject); latest.current = subject;   // newest subject, so a long re-check doesn't overwrite later changes
  const docs = subject.docs || [];
  const links = (subject.graph.edges || []).filter(e => e.type === "prerequisite");
  const byPerson = links.filter(e => e.checkedBy === "person").length;
  const onGraphChange = onUpdate ? (g) => onUpdate({ ...latest.current, graph: g }) : null;
  const anyBusy = busy || oneCheck?.status === "working";

  // ── Claude text API (same as the Upload screen) ──
  const callClaude = makeCaller(apiKey);   // TA point 20: shared caller (token meter, budget, retries, clear errors)

  // TA point 12: find links again across all PDFs and check every AI link a second time
  const recheck = async () => {
    setBusy(true); setRecheckMsg(null); setOneCheck(null); setStep("Starting...");
    try {
      const r = await recheckAllLinks(callClaude, latest.current.graph, latest.current.docs || [], setStep);
      onUpdate({ ...latest.current, graph: { ...latest.current.graph, edges: r.graph.edges, removedLinks: r.graph.removedLinks } });
      const s = r.stats;
      setRecheckMsg({ ok: s.problems.length === 0,
        text: `Re-check done: ${s.kept} AI link${s.kept !== 1 ? "s" : ""} kept (${s.added} new) · ${s.dropped} dropped · ${s.reversed} direction${s.reversed !== 1 ? "s" : ""} corrected · ${s.personKept} link${s.personKept !== 1 ? "s" : ""} checked by a person left as they are.`
          + (s.unchecked ? ` ${s.unchecked} could not be checked (marked “not checked”).` : ""),
        problems: s.problems });
    } catch (e) { setRecheckMsg({ ok: false, text: `Re-check failed: ${e.message}`, problems: [] }); }
    setBusy(false); setStep("");
  };

  // "Re-check" on a Not-linked card: look for links for that one concept only (cheaper than the whole subject)
  const recheckOne = async (id) => {
    setOneCheck({ id, status: "working" });
    try {
      const r = await linkOneConcept(callClaude, latest.current.graph, latest.current.docs || [], id);
      onUpdate({ ...latest.current, graph: { ...latest.current.graph, edges: r.graph.edges, removedLinks: r.graph.removedLinks } });
      const s = r.stats;
      const text = s.added ? `✓ ${s.added} link${s.added !== 1 ? "s" : ""} found and checked`
        : s.dropped ? `No links kept — the checker dropped ${s.dropped} suggestion${s.dropped !== 1 ? "s" : ""}`
        : "No links found — this concept does not need, or lead to, another concept";
      setOneCheck({ id, status: "done", ok: s.problems.length === 0, text: text + (s.problems.length ? ` · ⚠ ${s.problems.join(" · ")}` : "") });
    } catch (e) { setOneCheck({ id, status: "failed", ok: false, text: `⚠ Could not re-check: ${e.message}` }); }
  };

  // links CSV (for measuring link accuracy later — TA point 13)
  const downloadLinks = () => {
    const csv = "﻿" + linksCsv(subject);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (subject.name || "subject").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const d = new Date();
    const ymd = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    a.href = url; a.download = `learnova-links-${slug}-${ymd}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const graphProps = { onGraphChange, onStudy: onSelect, onRecheckOne: onUpdate ? recheckOne : null, oneCheck, busy: anyBusy };

  return (
    <div className="fade">
      <div className="kg-head">
        <div>
          <div className="kg-title-row">
            <span className="kg-title">Knowledge Graph</span>
            <span className="kg-subject">{subject.name}</span>
          </div>
          <div className="section-sub">{Object.values(subject.graph.nodes).length} concepts · {links.length} prerequisite link{links.length!==1?"s":""}{byPerson?` (${byPerson} checked by a person)`:""}</div>
        </div>
        <div className="kg-actions">
          {onUpdate&&<button className="kg-btn" onClick={recheck} disabled={anyBusy||Object.keys(subject.graph.nodes).length<2}><IconRefresh/>{busy?"Re-checking…":"Re-check links"}</button>}
          <button className="kg-btn" onClick={downloadLinks} disabled={links.length===0&&!(subject.graph.removedLinks||[]).length}><IconDownload/>Links CSV</button>
        </div>
      </div>
      {(busy||recheckMsg)&&(
        <div className="card mb16 kg-recheck-msg" style={{fontSize:12,padding:"12px 16px",...(recheckMsg&&!recheckMsg.ok?{borderColor:"#fcd34d",background:"#fffbeb"}:{})}}>
          {busy?<div>⏳ {step}</div>:<>
            <div>{recheckMsg.ok?"✅":"⚠"} {recheckMsg.text}</div>
            {recheckMsg.problems?.length>0&&<div style={{marginTop:4}}>Problems: {recheckMsg.problems.join(" · ")}</div>}
          </>}
        </div>
      )}

      {/* Tabs */}
      <div className="kg-tabs">
        <button className={activeTab==="full"?"active":""} onClick={()=>{ setActiveTab("full"); setSelectedDocId(null); }}>Full graph</button>
        <button className={activeTab==="pdf"?"active":""} onClick={()=>setActiveTab("pdf")}>PDF-wise</button>
      </div>

      {/* Full graph tab */}
      {activeTab==="full"&&(
        <KnowledgeGraph subject={subject} filterDocId={null} {...graphProps}/>
      )}

      {/* PDF-wise tab */}
      {activeTab==="pdf"&&(
        <div>
          {docs.length===0?(
            <div className="empty"><div className="empty-icon">📂</div><div className="ts t3">No documents uploaded yet</div></div>
          ):(
            <>
              {/* Doc selector */}
              <div className="card mb16">
                <div className="card-label mb10">SELECT DOCUMENT</div>
                <div style={{display:"flex",flexDirection:"column",gap:8}}>
                  {docs.map((doc)=>{
                    const conceptCount=Object.values(subject.graph.nodes).filter(c=>conceptDocIds(c).includes(doc.id)).length;
                    const isActive=selectedDocId===doc.id;
                    return(
                      <div key={doc.id} onClick={()=>setSelectedDocId(isActive?null:doc.id)}
                        style={{display:"flex",alignItems:"center",gap:12,padding:"10px 14px",borderRadius:10,cursor:"pointer",
                          border:`1.5px solid ${isActive?"#ff6f61":"var(--b1)"}`,
                          background:isActive?"#fff5f4":"#fff",transition:"all 0.15s"}}>
                        <span style={{fontSize:20}}>{doc.fileType==="PDF"?"📕":doc.fileType==="DOCX"?"📘":"📄"}</span>
                        <div style={{flex:1}}>
                          <div style={{fontSize:13,fontWeight:600,color:isActive?"#e8503f":"var(--t1)"}}>{doc.name}</div>
                          <div className="txs t3 tm">{conceptCount} concepts · {doc.topic}</div>
                        </div>
                        <div style={{fontSize:11,fontFamily:"var(--mono)",color:"var(--t4)"}}>{new Date(doc.uploadedAt).toLocaleDateString("en-IN",{day:"2-digit",month:"short"})}</div>
                        {isActive&&<div style={{color:"#ff6f61",fontWeight:700,fontSize:13}}>✓</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Graph for selected doc */}
              {selectedDocId?(
                <KnowledgeGraph subject={subject} filterDocId={selectedDocId} {...graphProps}/>
              ):(
                <div className="empty" style={{padding:"32px 20px"}}>
                  <div className="empty-icon">☝️</div>
                  <div className="ts t3">Select a document above to see its knowledge graph</div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default GraphScreen;

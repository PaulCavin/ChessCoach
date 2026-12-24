"""Pages de jeu (D-019) : choix de l'adversaire, partie, bilan, explication du calcul de l'Elo."""

from __future__ import annotations

import html
import sqlite3

import chess

from chesscoach.learn import store
from chesscoach.learn.curriculum import LESSONS, SPARRINGS
from chesscoach.learn.path import current_estimate, lessons_for_tag
from chesscoach.play.bots import BOTS, closest
from chesscoach.play.session import state
from chesscoach.report.learn import as_json, elo_text, page
from chesscoach.report.render import TAG_LABEL

RESULT_FR = {"win": "Gagné", "draw": "Nulle", "loss": "Perdu"}

SETUP_JS = """
$('#go').onclick=()=>{const b=$('#go');b.disabled=true;post('/api/play/new',{opponent:+$('#opp').value,color:$('#color').value}).then(j=>location='/play/'+j.id).catch(e=>{b.disabled=false;$('#err').textContent=e.message})};"""


def setup_page(conn: sqlite3.Connection, username: str) -> str:
    est = current_estimate(conn, username)
    pick = closest(est.elo)
    options = "".join(
        f'<option value="{b.elo}"{" selected" if b is pick else ""}>{html.escape(b.name)} · {b.elo}'
        f"{' (conseillé)' if b is pick else ''}</option>"
        for b in BOTS
    )
    past = "".join(
        f'<li><a href="/play/{g["id"]}"><span>{RESULT_FR[g["result"]]} contre {g["opponent"]}</span>'
        f"<small>{g['finished_at'][:10]}</small></a></li>"
        for g in reversed(store.rated_games(conn, username)[-10:])
    )
    history = f'<div class="card" style="margin-top:12px"><b>Dernières parties</b><ul class="lessons">{past}</ul></div>'
    field = "width:100%;min-height:44px;margin-top:4px;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit"
    body = f"""<div class="top"><h1>Jouer pour l'Elo</h1><a href="/learn">Mon parcours</a></div>
<div class="card"><p style="margin-top:0">Pas de pendule et pas de retour en arrière : joue comme en vraie partie. L'adversaire conseillé est celui qui renseigne le mieux ton niveau.</p>
<label>Adversaire<select id="opp" style="{field}">{options}</select></label>
<label style="display:block;margin-top:12px">Ta couleur<select id="color" style="{field}"><option value="random">Au hasard</option><option value="white">Blancs</option><option value="black">Noirs</option></select></label>
<div class="row"><button class="btn main" id="go">Commencer</button></div><p id="err" class="no" role="alert"></p></div>
<p class="muted">Elo estimé : <b>{est.elo}</b>. {elo_text(est)} <a href="/play/about">Comment c'est calculé</a></p>{history if past else ""}"""
    return page("Jouer", body, script=SETUP_JS)


PLAY_JS = """
const svg=$('svg.board');let G=D.state,busy=false,err='',pending=null,view=null,rep=null,mi=0,asking=false;flip=D.flip;
const input=boardInput(svg,{legal:()=>busy||view?[]:G.legal,fen:()=>G.fen,draw,move});
function draw(){const e=input.extra();
if(view){e.arrows=[[...uciSq(view.played.slice(0,2)),...uciSq(view.played.slice(2,4)),'#e5533d','red']];if(view.best)e.arrows.push([...uciSq(view.best.slice(0,2)),...uciSq(view.best.slice(2,4)),'#3ca63c','green']);$('#bsq').innerHTML=renderBoard(view.fen,e);return}
lastHl(e,pending||G.last);$('#bsq').innerHTML=renderBoard(pending?applyMove(G.fen,pending):G.fen,e)}
function move(code){pending=code;send(()=>post('/api/play/move',{id:G.id,ply:G.ply,move:code.slice(0,-1)}))}
function send(call){busy=true;err='';paint();call().then(j=>{G=j;pending=null;busy=false;paint();if(G.result&&D.rated)loadReport()}).catch(e=>{busy=false;pending=null;err=e.message;paint()})}
const sync=()=>send(()=>post('/api/play/resume',{id:G.id}));
function on(id,f){const b=$('#'+id);if(b)b.onclick=f}
function movesText(){return G.sans.map((s,i)=>{const n=i+D.first;return (n%2===0?(n/2+1)+'. ':i===0?((n-1)/2+1)+'… ':'')+fr(s)}).join(' ')}
function paint(){draw();let h='';
if(G.result){const won=D.goal?/^objectif atteint/.test(G.reason):G.result==='win';h=`<div class="big ${won?'ok':'no'}">${D.goal?(won?'Objectif atteint':'Objectif manqué'):{win:'Gagné',draw:'Nulle',loss:'Perdu'}[G.result]}</div><p class="muted">${esc(D.goal?G.reason.replace(/^objectif [^:]+: /,''):G.reason)}</p>`;
if(D.rated){h+=`<p>${G.estimate?`Elo estimé : <b>${G.estimate.elo}</b>. <span class="muted">${esc(G.estimate.text)}</span>`:''}</p>${report()}`}
h+=`<div class="row">${D.goal?'<button class="btn main" id="retry">Recommencer</button>':'<a class="btn main" href="/play">Nouvelle partie</a>'}<a class="btn" href="${D.back}">${D.goal?'Retour à la leçon':'Mon parcours'}</a></div>`}
else if(asking)h='<div class="big">Abandonner la partie ?</div><p class="muted">Elle comptera comme une défaite.</p><div class="row"><button class="btn" id="yes">Abandonner</button><button class="btn main" id="no">Continuer</button></div>';
else h=`<div class="big">${busy?'Le coach réfléchit…':G.my_turn?'À toi de jouer':'Au coach de jouer'}</div>${G.check&&!busy?'<p class="no">Échec !</p>':''}${err?`<p class="no" role="alert">${esc(err)}</p><div class="row"><button class="btn" id="sync">Réessayer</button></div>`:''}<div class="row"><button class="btn" id="resign">Abandonner</button></div>`;
$('#panel').innerHTML=h;$('#moves').textContent=movesText();
on('sync',sync);on('resign',()=>{asking=true;paint()});on('no',()=>{asking=false;paint()});on('yes',()=>{asking=false;send(()=>post('/api/play/resign',{id:G.id}))});
on('retry',()=>post('/api/play/new',{sparring:D.sparring}).then(j=>location='/play/'+j.id).catch(e=>{err=e.message;paint()}));
on('prev',()=>go(mi-1));on('nxt',()=>go(mi+1));on('rr',loadReport)}
function go(n){mi=n;view=rep.moments[mi];paint()}
function report(){if(!rep)return '<p class="muted">Analyse de tes coups en cours…</p>';if(rep.status==='error')return `<p class="no">${esc(rep.error)}</p><div class="row"><button class="btn" id="rr">Relancer l'analyse</button></div>`;
if(!rep.moments.length)return '<p class="ok">Aucune erreur importante trouvée dans cette partie.</p>';const m=rep.moments[mi];
return `<p class="muted">${rep.blunders} gaffe(s) et ${rep.mistakes} erreur(s) sur ${rep.moves} coups.</p><p><b>Moment ${mi+1} sur ${rep.moments.length}, coup ${m.number}</b><br>Tu as joué <b class="no">${esc(fr(m.san))}</b>${m.best_san?`, Stockfish préfère <b class="ok">${esc(fr(m.best_san))}</b>`:''}. <span class="muted">${(m.before/100).toFixed(1)} → ${(m.after/100).toFixed(1)}</span></p><p>${esc(m.label)}${m.lesson?` : <a href="/lesson/${m.lesson.id}">revoir « ${esc(m.lesson.title)} »</a>`:''}</p><div class="row"><button class="btn" id="prev" ${mi?'':'disabled'}>Précédent</button><button class="btn" id="nxt" ${mi+1<rep.moments.length?'':'disabled'}>Suivant</button></div>`}
function loadReport(){rep=null;paint();const ask=()=>fetch('/api/play/'+G.id+'/report').then(r=>r.json()).then(j=>{if(j.status==='pending')return setTimeout(ask,1500);if(j.ok===false)j={status:'error',error:j.error};rep=j;if(j.moments&&j.moments.length){mi=0;view=j.moments[0]}paint()}).catch(()=>{rep={status:'error',error:'Serveur injoignable.'};paint()});ask()}
$('#flip').onclick=()=>{flip=!flip;draw()};
paint();if(G.result){if(D.rated)loadReport()}else if(!G.my_turn)sync();
"""


def play_page(game: sqlite3.Row, payload: dict) -> str:
    sparring = SPARRINGS.get(game["sparring"]) if game["sparring"] else None
    if sparring:
        title = sparring.title
        lesson = next(x for x in LESSONS if sparring.id in x.sparrings)
        back = f"/lesson/{lesson.id}"
        goal = "Gagne cette position." if sparring.goal == "win" else f"Tiens la nulle pendant {sparring.hold} coups."
        lead = f'<div class="card" style="margin-bottom:12px"><b>{goal}</b> {html.escape(sparring.brief)}</div>'
    else:
        title, back, lead = f"Contre {game['opponent']}", "/learn", ""
    start = chess.Board(game["start_fen"])
    data = {
        "state": payload,
        "flip": game["color"] == "black",
        "rated": game["kind"] == "assess",
        "goal": sparring.goal if sparring else None,
        "sparring": game["sparring"],
        "back": back,
        "first": start.ply(),
    }
    body = f"""<div class="top"><h1>{html.escape(title)}</h1><a href="{back}">{"Leçon" if sparring else "Mon parcours"}</a></div>{lead}
<div class="boardwrap"><svg class="board" viewBox="0 0 360 360"><g id="bsq"></g></svg></div>
<div class="card panel" id="panel" aria-live="polite"></div>
<div class="row"><button class="btn" id="flip">Retourner l'échiquier</button></div><p class="muted" id="moves"></p>"""
    return page(title, body, script=f"const D={as_json(data)};{PLAY_JS}", pieces=True)


def with_estimate(conn: sqlite3.Connection, username: str, game: sqlite3.Row) -> dict:
    """État de la partie, complété par l'Elo dès qu'une partie d'évaluation est finie."""
    out = state(game)
    if game["kind"] == "assess" and game["result"]:
        est = current_estimate(conn, username)
        out["estimate"] = {"elo": est.elo, "text": elo_text(est)}
    return out


def decorate_report(report: dict, elo: int) -> dict:
    """Ajoute à chaque moment le nom français du type d'erreur et la leçon qui le travaille."""
    for m in report.get("moments", []):
        m["label"] = TAG_LABEL[m["tag"]]
        lessons = lessons_for_tag(m["tag"], elo)
        m["lesson"] = {"id": lessons[0].id, "title": lessons[0].title} if lessons else None
    return report


def about_page() -> str:
    body = """<div class="top"><h1>Comment l'Elo est estimé</h1><a href="/learn">Mon parcours</a></div><div class="card">
<p style="margin-top:0">Tu joues contre des adversaires de force connue. Battre un adversaire à 1000 fait monter l'estimation, perdre la fait descendre, et l'écart dépend de la surprise : c'est la formule Elo habituelle.</p>
<p>Le coach part du niveau que tu as déclaré, puis tes parties prennent vite le dessus. Les plus récentes pèsent davantage, pour suivre tes progrès.</p>
<p>La fourchette dit où se trouve ton niveau avec 90 % de confiance. Elle se resserre à chaque partie. Avant 5 parties, le chiffre est provisoire.</p>
<p><b>Ce que ce chiffre n'est pas.</b> La force des adversaires a été mesurée entre programmes, sur l'échelle de Stockfish. Elle peut s'écarter de ta cote Chess.com, Lichess ou FFE, et elle est sans doute plus haute pour un débutant : un joueur à 790 sur Chess.com perd à peu près autant par coup que notre adversaire à 1000. Sers-t'en surtout pour suivre ta progression.</p>
<p>Les gaffes et les erreurs de tes parties sont montrées dans le bilan, mais elles n'entrent pas dans le calcul.</p></div>"""
    return page("Elo estimé", body)
